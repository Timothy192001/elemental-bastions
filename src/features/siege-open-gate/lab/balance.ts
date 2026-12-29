// Whole defenses without a picture, by a player who stands in the yard and by one who goes out through the gate and fights near it
// (`BLOWS` damage a second at the nearest foe, 100 health, back after 5 s): who wins and how long the wall holds.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-open-gate/lab/balance.ts <attacker> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { Portcullis } from '../../ov83-gatehouse-portcullis/siege.ts'

const DT = 1 / 20
const BLOWS = 22
/** Share of a blow the hero feels (`HERO.taken` in stage3.ts, which node cannot load), and how far from the gate they go. */
const TAKEN = 0.35
const LEASH = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const attacker = (argv[2] ?? 'flame') as FactionId
const seeds = Number(argv[3] ?? 3)
const trophies = Number(argv[4] ?? 1200)

function play(defender: FactionId, seed: number, out: boolean) {
  const base = generateAiBase(trophies, seed, defender)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: generateAiBase(trophies, seed + 77, attacker).garrison, defenders: base.garrison,
    wallLevel: base.wallLevel, turretLevel: base.turretLevel, player: 'defender', trophies: { attack: trophies, defend: trophies },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const h = (m.hero = { x: 0, z: FACE + 9, yaw: 0, up: true as boolean })
  let [hp, back, falls] = [100, 0, 0]
  m.onHero = (d) => void (hp -= d * TAKEN)
  const iron = new Portcullis(m)
  m.begin()
  for (let t = 0; !m.result && t < 600; t += DT) {
    if (out && m.stage === 'outer') {
      if (h.up && hp <= 0) {
        h.up = false
        back = 5
        falls++
      }
      if (!h.up && (back -= DT) <= 0) Object.assign(h, { up: true, x: 0, z: FACE + 9 }, void (hp = 100))
      if (h.up) {
        let to = { x: 0, z: FACE - 6, id: -1 }
        let best = 99
        for (const f of m.heroTargets('defender')) {
          const d = Math.hypot(f.x - h.x, f.z - h.z)
          if (!f.thing && d < best && f.z < FACE && Math.hypot(f.x, f.z - FACE) < LEASH) [best, to] = [d, f]
        }
        const d = Math.hypot(to.x - h.x, to.z - h.z)
        if (d > 1.6) {
          h.x += ((to.x - h.x) / d) * 6 * DT
          h.z += ((to.z - h.z) / d) * 6 * DT
        } else if (to.id >= 0) m.strikeAt('defender', to.id, BLOWS * DT, 0, h.x, h.z)
      }
    } else if (out) Object.assign(h, { up: true, x: 0, z: 14 })
    m.step(DT)
    iron.step(DT)
    m.events.length = 0
  }
  return { held: m.stage1Time, lost: m.result?.winner === 'attacker', falls }
}

for (const out of [false, true]) {
  const all = FACTION_IDS.filter((d) => d !== attacker).flatMap((d) => Array.from({ length: seeds }, (_, i) => play(d, 11 + i * 13, out)))
  const mean = (f: (r: (typeof all)[number]) => number): number => all.reduce((n, r) => n + f(r), 0) / all.length
  console.log(attacker, out ? 'goes out' : 'in the yard', `| base lost ${all.filter((r) => r.lost).length}/${all.length}, wall held ${mean((r) => r.held).toFixed(0)} s, hero fell ${mean((r) => r.falls).toFixed(1)} times`)
}
