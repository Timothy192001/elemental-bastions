// Whole defenses without a picture, every faction against every other: the outer guard holding the roads, and lying in ambush
// whenever it can. The enemy has its ram and trebuchets. Some 40 s a row: give each row a process of its own.
//   stand  the hero stays behind the gate          fight  the hero goes out and strikes the foremost (16 damage, twice a second)
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-guard-ambush/lab/balance.ts <stand|fight> <hold|ambush> [seed] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { OuterGuard } from '../../siege-outer-guard/siege.ts'
import { SiegeTrain } from '../../siege-ram-catapult/siege.ts'
import { ID, ambushOf, teach } from '../ambush.ts'

const DT = 1 / 20
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const kind = argv[2] ?? 'stand'
const way = argv[3] ?? 'ambush'
const seed = Number(argv[4] ?? 11)
const trophies = Number(argv[5] ?? 800)
teach()

function play(attacker: FactionId, defender: FactionId) {
  const base = generateAiBase(trophies, seed, defender)
  const foe = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: foe.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'defender', trophies: { attack: trophies, defend: trophies }, stance: 'lockdown', steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE + 9, yaw: Math.PI, up: true })
  const guard = new OuterGuard(m)
  guard.post()
  const train = new SiegeTrain(m, 'defender')
  m.begin()
  let cool = 0
  let felled = 0
  let lost = 0
  for (let t = 0; !m.result && t < 600; t += DT) {
    if (way === 'ambush' && m.stage === 'outer' && guard.order !== ID) guard.give(ID)
    if (kind === 'fight') {
      let to = null as { x: number; z: number; id: number; r: number } | null
      let near = 9
      for (const f of m.heroTargets('defender')) {
        const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r
        if (d < near) [near, to] = [d, f]
      }
      let lead = null as { x: number; z: number } | null
      if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'defender' && u.soldiers ? { x: -u.x, z: -u.z } : lead
      else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > FACE - 45 && (!lead || b.proxy.z > lead.z)) lead = b.proxy
      const go = to ?? lead
      const d = go ? Math.hypot(go.x - hero.x, go.z - hero.z) : 0
      if (go && d > 1.6) {
        hero.x += ((go.x - hero.x) / d) * 5 * DT
        hero.z += ((go.z - hero.z) / d) * 5 * DT
      }
      if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
        cool = 0.5
        m.strikeAt('defender', to.id, 16, 4, hero.x, hero.z)
      }
    }
    m.step(DT)
    guard.step(DT)
    train.step(DT)
    m.events.length = 0
    if (m.stage === 'outer' && m.stage1Time < 60) {
      const own = m.own('attacker')
      felled = own.total - own.left
      lost = guard.total - guard.left
    }
  }
  return { held: m.result?.winner === 'defender', broke: !!m.opening, wall: m.stage1Time, felled, lost, strikes: ambushOf(guard).sprung }
}

const all = FACTION_IDS.flatMap((a) => FACTION_IDS.filter((d) => d !== a).map((d) => play(a, d)))
const mean = (f: (r: (typeof all)[number]) => number): string => (all.reduce((n, r) => n + f(r), 0) / all.length).toFixed(1)
console.log(kind, way.padEnd(6), `seed ${seed}, ${trophies} trophies: held ${all.filter((r) => r.held).length}/${all.length}, wall breached ${all.filter((r) => r.broke).length}, outer siege ${mean((r) => r.wall)} s; in the first minute ${mean((r) => r.felled)} attackers and ${mean((r) => r.lost)} of the guard fell; ${mean((r) => r.strikes)} strikes`)
