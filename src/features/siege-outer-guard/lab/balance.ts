// Whole sieges without a picture that a player defends, each fought without the outer guard and with it under each order.
// Who holds, how long the wall stands, how many of the player's own soldiers are lost.
//   stand  the hero stays behind the gate and orders nothing
//   fight  the hero goes out to the foremost attackers and strikes what is in reach (`BLOW` damage, twice a second)
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-outer-guard/lab/balance.ts <stand|fight> [seeds] [trophies] [none,hold,back,charge,wise]
// (some two minutes a row: give each row a process of its own)
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { OuterGuard } from '../siege.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const kind = argv[2] ?? 'fight'
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 800)
const WAYS = (argv[5] ?? 'none,hold,back,charge,wise').split(',')

function play(attacker: FactionId, defender: FactionId, seed: number, way: string) {
  const base = generateAiBase(trophies, seed, defender)
  const foe = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: foe.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'defender', trophies: { attack: trophies, defend: trophies }, stance: 'lockdown', steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE + 9, yaw: Math.PI, up: true })
  const guard = way === 'none' ? null : new OuterGuard(m)
  guard?.post()
  m.begin()
  if (way === 'back') guard!.give('back')
  let cool = 0
  for (let t = 0; !m.result && t < 600; t += DT) {
    // charge: whenever it can be. wise: once they come within 60 m of the wall, and back to the wall after it
    if (guard && m.stage === 'outer') {
      let front = -Infinity
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) front = Math.max(front, b.proxy.z)
      if ((way === 'charge' || way === 'wise') && guard.wait <= 0 && guard.order !== 'charge' && front > FACE - 60) guard.give('charge')
      else if (way === 'wise' && guard.order === 'hold' && guard.wait > 0) guard.give('back')
    }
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
          m.strikeAt('defender', to.id, BLOW, 4, hero.x, hero.z)
        }
      }
    }
    m.step(DT)
    guard?.step(DT)
    m.events.length = 0
  }
  return { m, guard, held: m.result?.winner === 'defender' }
}

for (const way of WAYS) {
  let [held, n, wall, broke, lost, left] = [0, 0, 0, 0, 0, 0]
  const by: Record<string, number> = {}
  for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13, way)
    n++
    if (r.held) {
      held++
      by[defender] = (by[defender] ?? 0) + 1
    }
    if (r.m.opening) broke++
    wall += r.m.stage1Time
    const q = r.m.result!
    lost += (q.deployed.defender - q.survivors.defender) / Math.max(1, q.deployed.defender)
    left += r.guard ? r.guard.left / r.guard.total : 0
  }
  console.log(kind, trophies, way.padEnd(7), `held ${held}/${n}, breached ${broke}, outer siege ${(wall / n).toFixed(0)} s, own soldiers lost ${((100 * lost) / n).toFixed(0)}%, guard left ${((100 * left) / n).toFixed(0)}%`, JSON.stringify(by))
}
