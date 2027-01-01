// Whole sieges without a picture that a player attacks, with and without the ladders (ordered whenever they can be): who wins,
// how long the wall holds, how many are left. A stand-in for the hero goes with the foremost squad and strikes what is in reach.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-scaling-ladders/lab/balance.ts <wall|split> <ladders|none> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { WallStairs } from '../../siege-wall-stairs/siege.ts'
import { Escalade } from '../siege.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const how = argv[2] ?? 'wall'
const use = argv[3] !== 'none'
const seeds = Number(argv[4] ?? 2)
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
  const ladders = new Escalade(m)
  const stairs = new WallStairs(m)
  let given = 0
  let top = 0
  m.begin()
  let cool = 0
  let said = 0
  for (let t = 0; !m.result && t < 600; t += DT) {
    if ((said -= DT) <= 0) {
      said = 20
      const ids = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.id)
      if (how === 'wall') m.command({ command: 'attack-wall' })
      else if (t < 1) ids.forEach((id, i) => m.command({ command: i % 2 ? 'flank-right' : 'flank-left', squads: [id] }))
    }
    let to = null as { x: number; z: number; id: number; r: number } | null
    let near = 9
    for (const f of m.heroTargets('attacker')) {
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
    ladders.step(DT)
    stairs.step(DT)
    top = Math.max(top, ladders.up)
    if (use && ladders.state === 'ready' && ladders.give() === null) given++
    m.events.length = 0
  }
  return { m, given, top, told: ladders.told, win: m.result?.winner === 'attacker' }
}

const sum = { n: 0, won: 0, breached: 0, wall: 0, left: 0, given: 0, top: 0, raised: 0, up: 0, guards: 0, turrets: 0, pushed: 0 }
const each: string[] = []
for (const attacker of FACTION_IDS) {
  let own = 0
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13)
    sum.n++
    if (r.win) (sum.won++, own++)
    if (r.m.opening) sum.breached++
    sum.wall += r.m.stage1Time
    sum.left += r.m.own('attacker').left / r.m.own('attacker').total
    sum.given += r.given
    sum.top += r.top
    for (const k of ['raised', 'up', 'guards', 'turrets', 'pushed'] as const) sum[k] += r.told[k]
  }
  each.push(`${attacker} ${own}/${3 * seeds}`)
}
const a = (v: number): string => (v / sum.n).toFixed(1)
console.log(how.padEnd(5), use ? 'ladders' : 'none   ', trophies, `won ${sum.won}/${sum.n}, breached ${sum.breached}, wall ${a(sum.wall)} s, own left ${a(100 * sum.left)}% | a siege: orders ${a(sum.given)}, ladders ${a(sum.raised)}, got up ${a(sum.up)} (at once ${a(sum.top)}), guards ${a(sum.guards)}, turrets ${a(sum.turrets)}, pushed over ${a(sum.pushed)} |`, each.join(', '))
