// Whole sieges without a picture that a player attacks, with and without the smoke screen (laid whenever it can be): who wins, how long the
// wall holds, how many are left. A stand-in for the hero goes with the foremost squad and strikes what is in reach.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-smoke-screen/lab/balance.ts <wall|split|pincer|feint|column> <smoke|none> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import type { PlanId } from '../../siege-battle-plans/rules.ts'
import { BattlePlans } from '../../siege-battle-plans/siege.ts'
import { SmokeScreen } from '../siege.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const how = argv[2] ?? 'wall'
const seeds = Number(argv[4] ?? 2)
const smoke = argv[3] !== 'none'
const trophies = Number(argv[5] ?? 800)

function play(attacker: FactionId, defender: FactionId, seed: number) {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE - 102, yaw: 0, up: true })
  const field = new FieldArmy(m)
  const plans = new BattlePlans(m)
  const screen = new SmokeScreen(m)
  // (without: the order is given at the same moments, and does nothing)
  if (!smoke) screen.covers = () => false
  // the first bank: what the squads on its road lose while it lies there
  const road = { ids: [] as string[], was: 0, now: 0, blows: 0 }
  const health = (): number => road.ids.reduce((sum, id) => sum + (m.bands.get(id)?.q.members.reduce((h, s) => h + s.hp, 0) ?? 0), 0)
  let hurt = 0
  m.begin()
  let cool = 0
  let said = 0
  let struck = -1
  if (how !== 'wall' && how !== 'split') {
    const no = plans.give(how as PlanId)
    if (no) console.log('refused:', no)
  }
  for (let t = 0; !m.result && t < 600; t += DT) {
    if ((said -= DT) <= 0) {
      said = 20
      const ids = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.id)
      if (how === 'wall') m.command({ command: 'attack-wall' })
      else if (how === 'split' && t < 1) ids.forEach((id, i) => m.command({ command: i % 2 ? 'flank-right' : 'flank-left', squads: [id] }))
    }
    const foes = m.heroTargets('attacker')
    let to = null as { x: number; z: number; id: number; r: number } | null
    let near = 9
    for (const f of foes) {
      const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
      if (d < near) [near, to] = [d, f]
    }
    let lead = null as { x: number; z: number } | null
    if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
    else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
    const go = to ?? lead
    if (go) {
      const dx = go.x - hero.x
      const dz = go.z - hero.z
      const d = Math.hypot(dx, dz)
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
    field.step(DT)
    plans.step(DT)
    screen.step(DT)
    // (as a player would: once somebody is under their fire, and not on the way there)
    const front = Math.max(...[...m.bands.values()].map((b) => (b.q.side === 'attack' && b.q.members.length ? b.proxy.z : -Infinity)))
    if (screen.state === 'ready' && front > FACE - 30 && screen.give() === null && screen.laid === 1) {
      road.ids = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length && Math.abs(b.proxy.x - screen.across(b.proxy.z)) < 14).map((b) => b.id)
      road.was = road.now = health()
    }
    if (screen.laid === 1 && screen.road) road.now = health()
    for (const e of m.events as unknown as { from: string; e: { type: string; hpLost?: number } }[]) if (e.from === 'turrets' && e.e.type === 'hit') hurt += e.e.hpLost ?? 0
    if (struck < 0 && plans.plan && plans.part === 'strike') struck = m.stage1Time
    m.events.length = 0
  }
  return { m, lost: road.was ? 1 - road.now / road.was : 0, hurt, laid: screen.laid, struck, win: m.result?.winner === 'attacker' }
}

let [wins, n, broke, wall, left, struck, hurt, laid, lost] = [0, 0, 0, 0, 0, 0, 0, 0, 0]
const each: string[] = []
for (const attacker of FACTION_IDS) {
  let own = 0
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13)
    n++
    if (r.win) (wins++, own++)
    if (r.m.opening) broke++
    wall += r.m.stage1Time
    struck += r.struck
    hurt += r.hurt
    laid += r.laid
    lost += r.lost
    left += r.m.own('attacker').left / r.m.own('attacker').total
  }
  each.push(`${attacker} ${own}/${3 * seeds}`)
}
console.log(how.padEnd(6), smoke ? 'smoke' : 'none ', trophies, `won ${wins}/${n}, breached ${broke}, wall ${(wall / n).toFixed(0)} s, strike at ${(struck / n).toFixed(0)} s, turrets dealt ${(hurt / n).toFixed(0)}, screens ${(laid / n).toFixed(1)}, on that road lost ${((100 * lost) / n).toFixed(0)}% under the first, own left ${((100 * left) / n).toFixed(0)}%`, '|', each.join(', '))
