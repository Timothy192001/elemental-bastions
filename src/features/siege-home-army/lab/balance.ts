// Whole sieges without a picture that a player defends, the same ones without the army before the walls and with it.
//   none    as it was
//   line / back    the order stands from the start
//   strike  a countercharge whenever there is one to be had, the line between them
//   spring  under the guns until the first of them is 24 m before the wall, then the countercharge
// The hero fights before the gate and strikes what is in reach (`BLOW` damage, twice a second), the garrison mans the walls.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-home-army/lab/balance.ts <none|line|back|strike|spring> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import type { OrderId } from '../rules.ts'
import { HomeArmy } from '../siege.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const kind = argv[2] ?? 'line'
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 800)

function play(attacker: FactionId, defender: FactionId, seed: number) {
  const base = generateAiBase(trophies, seed, defender)
  const foe = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: foe.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'defender', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const post = { x: 0, z: FACE - 10 }
  const hero = (m.hero = { ...post, yaw: Math.PI, up: true })
  const army = kind === 'none' ? null : new HomeArmy(m)
  m.begin()
  let cool = 0
  let lost = -1
  for (let t = 0; !m.result && t < 600; t += DT) {
    let to = null as { x: number; z: number; id: number; r: number } | null
    let near = 24
    for (const f of m.heroTargets('defender')) {
      const d = Math.hypot(f.x - hero.x, f.z - hero.z)
      if (d < near && (m.stage === 'inner' || Math.hypot(f.x - post.x, f.z - post.z) < 34)) [near, to] = [d, f]
    }
    const go = to ?? (m.stage === 'inner' ? { x: 0, z: 0 } : post)
    const d = Math.hypot(go.x - hero.x, go.z - hero.z)
    if (d > 1.6) {
      hero.x += ((go.x - hero.x) / d) * 5 * DT
      hero.z += ((go.z - hero.z) / d) * 5 * DT
    }
    if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
      cool = 0.5
      m.strikeAt('defender', to.id, BLOW, 4, hero.x, hero.z)
    }
    if (army && t > 1) {
      let near = false
      if (kind === 'spring') for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > FACE - 24) near = true
      const want = kind !== 'spring' ? (kind as OrderId) : near ? 'strike' : 'back'
      if (army.order !== want && (army.order !== 'strike' || !near)) army.give(want)
    }
    m.step(DT)
    army?.step(DT)
    if (army && lost < 0 && t > 1 && !army.left) lost = m.stage1Time
    m.events.length = 0
  }
  return { m, army, lost, win: m.result?.winner === 'defender' }
}

let [won, held, n, wall, theirs, home, over] = [0, 0, 0, 0, 0, 0, 0]
for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
  const r = play(attacker, defender, 11 + i * 13)
  n++
  if (r.win) won++
  if (!r.m.opening) held++
  if (r.lost >= 0) over++
  wall += r.m.stage1Time
  theirs += r.m.own('attacker').left / r.m.own('attacker').total
  home += r.army ? r.army.left / (r.army.units.length * 6) : 0
}
console.log(`${kind.padEnd(6)} ${trophies}: won ${won}/${n}, wall never fell ${held}, outside ${(wall / n).toFixed(0)} s, attackers left ${((100 * theirs) / n).toFixed(0)}%, field army left ${((100 * home) / n).toFixed(0)}%, wiped out in ${over}`)
