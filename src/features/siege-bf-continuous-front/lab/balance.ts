// Whole attack sieges without a picture, each fought twice: as before (the batches) and with one continuous front. Both with
// the features that change who is on the field and when (the garrison outside the walls, the champion, the pacing, a
// War Gate tactic), and a stand-in for the player who fights beside the foremost squad and goes for the champion.
// Who wins, how long the wall holds and the whole siege lasts, the longest lull with no blow struck, and the champion.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-continuous-front/lab/balance.ts [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import * as championRules from '../../siege-champions/rules.ts'
import * as encounterRules from '../../siege-champions/encounter.ts'
import { bare } from '../../siege-champions/lab/play.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import * as paceRules from '../../siege-pacing-summary/pace.ts'
import * as storyRules from '../../siege-pacing-summary/rules.ts'
import { Army } from '../../astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../../astra-siege-long-approach-garrison/approach.ts'
import * as orderRules from '../../war-gate-tactics/rules.ts'
import * as tacticRules from '../../war-gate-tactics/siege.ts'
import { Continuity } from '../continuous.ts'
import { FLOW } from '../flow.ts'
import { PATHS } from '../siblings.ts'

const DT = 1 / 20
/** the stand-in's blow and how often; on the champion its damage a second while it is near */
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const seeds = Number(argv[2] ?? 2)
const trophies = argv[1]?.endsWith('balance.ts') ? Number(argv[3] ?? 800) : 800

export const FOUND = {
  [PATHS.orders]: orderRules, [PATHS.champions]: championRules, [PATHS.encounter]: encounterRules, [PATHS.pace]: paceRules, [PATHS.story]: storyRules, [PATHS.tactic]: tacticRules,
}

export interface Played { win: boolean; wall: number; total: number; breached: boolean; lull: number; left: number; champion: string; came: number; reliefIn: number; reserveIn: number; biggest: number }

/** One attack. `flow`: the continuous front, else the siege as it was. */
export function play(attacker: FactionId, defender: FactionId, seed: number, flow: Continuity | null, most = 600): Played {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE - 102, yaw: 0, up: true })
  // (in the order the game asks them: by their folders' names)
  extend(m)
  const army = new Army(m, 'low')
  const unscreen = army.screen()
  const watch = new Outwatch(m)
  const front = flow?.take(m) ?? null
  const champ = new encounterRules.Encounter(m, 'attacker', bare())
  const field = new FieldArmy(m)
  const pace = new paceRules.SiegePace(m)
  const tactic = new tacticRules.SiegeTactic(m, 'charge', null)
  m.begin()
  // Most ordinary sword strikes emit no sound event. Count actual damage
  // even if nobody fell, and include the transition in elapsed time.
  let wounded = false
  const hit = m.army.hit
  m.army.hit = function (id, blow) {
    const r = hit.call(this, id, blow)
    if (r) wounded = true
    return r
  }
  const prior = new Map<string, number>()
  let elapsed = 0
  let cool = 0
  let quiet = 0
  let lull = 0
  let came = -1
  let biggest = 0
  const sizes = new Map<string, number>()
  /** squads who were carried in through the breach, not called in after */
  const carried = new Set<string>()
  for (let t = 0; !m.result && t < most; t += DT) {
    elapsed += DT
    wounded = false
    const foes = m.heroTargets('attacker')
    let to = null as { x: number; z: number; id: number; r: number } | null
    let near = 9
    for (const f of foes) {
      const dx = f.x - hero.x, dz = f.z - hero.z
      const d = Math.sqrt(dx * dx + dz * dz) - f.r + (f.thing ? 4 : 0)
      if (d < near) { near = d; to = f }
    }
    let lead = null as { x: number; z: number } | null
    if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
    else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
    const go = to ?? lead
    if (go) {
      const dx = go.x - hero.x
      const dz = go.z - hero.z
      const d = Math.sqrt(dx * dx + dz * dz)
      if (d > 1.6) {
        hero.x += (dx / d) * 5 * DT
        hero.z += (dz / d) * 5 * DT
      }
      if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
        cool = 0.5
        m.strikeAt('attacker', to.id, BLOW, 4, hero.x, hero.z)
      }
    }
    m.step(DT)
    army.step(DT)
    watch.step(DT)
    front?.step(DT)
    champ.step(DT)
    field.step(DT)
    pace.step(DT)
    tactic.step(DT)
    if (champ.actor && came < 0) came = m.stage1Time
    let blows = wounded
    if (m.inner) {
      for (const u of m.inner.units) {
        if ((prior.get(u.id) ?? u.hp) > u.hp) blows = true
        prior.set(u.id, u.hp)
      }
      if ((prior.get('core') ?? m.inner.core.hp) > m.inner.core.hp) blows = true
      prior.set('core', m.inner.core.hp)
    }
    for (const { e } of m.events) if (e.type === 'thrown' || e.type === 'hit' || e.type === 'soldiers-fell' || e.type === 'impact' || e.type === 'turret-fired' || e.type === 'struck' || e.type === 'fell') blows = true
    m.events.length = 0
    if (m.inner && !carried.size) for (const u of m.inner.units) carried.add(u.id)
    if (m.inner) for (const u of m.inner.units) if (!sizes.has(u.id) && !carried.has(u.id) && (u.id.startsWith('reserve-') || u.id.startsWith('relief-'))) {
      sizes.set(u.id, u.soldiers)
      biggest = Math.max(biggest, u.soldiers)
    }
    if (elapsed > 20) {
      quiet = blows ? 0 : quiet + DT
      lull = Math.max(lull, quiet)
    }
  }
  m.army.hit = hit
  unscreen()
  champ.dispose()
  pace.dispose()
  flow?.close(m)
  const ids = [...sizes.keys()]
  return {
    win: m.result?.winner === 'attacker', wall: m.stage1Time, total: elapsed, breached: !!m.opening, lull, left: m.own('attacker').left / m.own('attacker').total,
    champion: champ.felled ? 'fell' : came >= 0 ? 'stood' : 'never', came, biggest,
    reserveIn: ids.filter((i) => i.startsWith('reserve-')).reduce((n, i) => n + sizes.get(i)!, 0), reliefIn: ids.filter((i) => i.startsWith('relief-')).reduce((n, i) => n + sizes.get(i)!, 0),
  }
}

// TUNE='{"champion":{"hp":0.6}}' tries other numbers of FLOW
const tune = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.TUNE
if (tune) for (const [k, v] of Object.entries(JSON.parse(tune) as Record<string, Record<string, number>>)) Object.assign((FLOW as unknown as Record<string, object>)[k], v)
const only = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ONLY

if (argv[1]?.endsWith('balance.ts')) {
  for (const continuous of only === 'continuous' ? [true] : only === 'waves' ? [false] : [false, true]) {
    const flow = continuous ? new Continuity(FOUND) : null
    let [wins, n, wall, total, broke, lull, left, fell, came, biggest, relief, reserve] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    let worstLull = 0
    for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
      const r = play(attacker, defender, 11 + i * 13, flow)
      n++
      if (r.win) wins++
      if (r.breached) broke++
      if (r.champion === 'fell') fell++
      wall += r.wall
      total += r.total
      lull += r.lull
      worstLull = Math.max(worstLull, r.lull)
      left += r.left
      came += Math.max(0, r.came)
      biggest = Math.max(biggest, r.biggest)
      relief += r.reliefIn
      reserve += r.reserveIn
    }
    flow?.dispose()
    console.log(
      continuous ? 'continuous' : 'waves     ', `trophies ${trophies}: won ${wins}/${n}, breached ${broke}, wall ${(wall / n).toFixed(0)} s, whole ${(total / n).toFixed(0)} s,`,
      `own left ${((100 * left) / n).toFixed(0)}%, longest lull ${(lull / n).toFixed(1)} s (worst ${worstLull.toFixed(1)}), champion came at ${(came / n).toFixed(0)} s, fell ${fell}/${n},`,
      `inside: biggest group ${biggest}, reserve ${(reserve / n).toFixed(1)} / relief ${(relief / n).toFixed(1)} men a siege`,
    )
  }
}
