// Whole attacks without a picture, as the game fights them: the long road and its outposts, the field army, the ram train,
// with and without the garrison going for the rams. When the gate falls, how far back the army still is, what the rams did.
//   node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/astra-siege-overhaul-finish-audit/lab/probe.ts [seeds] [trophies] [log]
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { extend, Outwatch } from '../../astra-siege-long-approach-garrison/approach.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { SiegeTrain } from '../../siege-ram-catapult/siege.ts'
import { RamSally } from '../sally.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []

export function attack(attacker: (typeof FACTION_IDS)[number], defender: (typeof FACTION_IDS)[number], seed: number, withSally: boolean, trophies = 800, log = false) {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  extend(m)
  const hero = (m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true })
  // (in the game's own order: the stage's followers by folder name)
  const watch = new Outwatch(m)
  const sally = withSally ? new RamSally(m) : null
  const field = new FieldArmy(m)
  const train = new SiegeTrain(m, 'attacker')
  sally?.link([watch, sally, field, train])
  m.begin()
  let cool = 0
  let said = 0
  let gateAt = -1
  let frontAtGate = 0
  let firstHit = -1
  let next = 0
  for (let t = 0; !m.result && t < 300 && m.stage === 'outer'; t += DT) {
    if ((said -= DT) <= 0) {
      said = 20
      m.command({ command: 'attack-wall' })
    }
    // the hero with the foremost squad, striking what is in reach (as the field army's balance lab)
    let to: { x: number; z: number; id: number; r: number } | null = null
    let near = 9
    for (const f of m.heroTargets('attacker')) {
      const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
      if (d < near) { near = d; to = f }
    }
    let lead: { x: number; z: number } | null = null
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
    const go = to ?? lead
    if (go) {
      const dx = go.x - hero.x, dz = go.z - hero.z, d = Math.hypot(dx, dz)
      if (d > 1.6) { hero.x += (dx / d) * 5 * DT; hero.z += (dz / d) * 5 * DT }
      if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) { cool = 0.5; m.strikeAt('attacker', to.id, BLOW, 4, hero.x, hero.z) }
    }
    m.step(DT)
    watch.step(DT)
    sally?.step(DT)
    field.step(DT)
    train.step(DT)
    sally?.settle(DT)
    if (firstHit < 0 && train.gate > 0) {
      firstHit = m.stage1Time
      frontAtGate = lead ? FACE - lead.z : 0
    }
    if (gateAt < 0 && m.sectionShare(m.ground.field.lanes.center.goal) <= 0) gateAt = m.stage1Time
    if (log && m.stage1Time >= next) {
      next += 6
      const rams = train.engines.filter((e) => e.kind === 'ram').map((e) => `${e.state}:${Math.round(e.hp)}@${Math.round(e.x)},${Math.round(e.z)}`)
      console.log('  ', m.stage1Time.toFixed(0), 'gate', m.sectionShare('gate').toFixed(2), 'rams', rams.join(' '), 'front', lead ? Math.round(lead.z) : '-', sally ? JSON.stringify(sally.info()).slice(0, 160) : '')
    }
    m.events.length = 0
  }
  const o = m.own('attacker')
  return { m, stage1: m.stage1Time, firstHit, frontAtGate, gateAt, lost: o.total - o.left, total: o.total, rams: { ...train.beaten }, win: m.result?.winner === 'attacker', sally }
}

if (import.meta.url === `file://${argv[1]}`) {
  const seeds = Number(argv[2] ?? 2)
  const trophies = Number(argv[3] ?? 800)
  const log = argv[4] === 'log'
  for (const withSally of [false, true]) {
    let n = 0, hitT = 0, gap = 0, stage1 = 0, lost = 0, beaten = 0, sent = 0, held = 0, breached = 0, unhit = 0
    const each: string[] = []
    for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
      const r = attack(attacker, defender, 11 + i * 13, withSally, trophies, log)
      n++
      if (r.firstHit >= 0) { hitT += r.firstHit; gap += r.frontAtGate } else unhit++
      stage1 += r.stage1
      lost += r.lost / r.total
      beaten += r.rams.ram
      if (r.m.opening) breached++
      if (r.sally) { sent += r.sally.sent; held += r.sally.held }
      each.push(`${attacker[0]}${defender[0]}:${r.firstHit < 0 ? '-' : r.firstHit.toFixed(0)}/${r.stage1.toFixed(0)}`)
    }
    const hits = n - unhit
    console.log(withSally ? 'garrison on the rams' : 'rams left alone     ', `${n} attacks: first ram blow at ${hits ? (hitT / hits).toFixed(0) : '-'} s (army ${hits ? (gap / hits).toFixed(0) : '-'} m back), ${unhit} never; wall ${(stage1 / n).toFixed(0)} s, breached ${breached}, rams wrecked ${beaten}, own lost ${((100 * lost) / n).toFixed(0)}%${withSally ? `, squads sent ${sent}, rams held ${held.toFixed(0)} s` : ''}`)
    console.log('   ', each.join(' '))
  }
}
