// Whole sieges without a picture: does anybody ever walk where a house stands? Prints how many places were looked at, how many
// lay in a house, and how near the nearest came. `errand`: the attackers are sent to every place inside in turn.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-inner-town/lab/walked.ts [seconds] [first seed]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { INNER_ZONE_IDS, orderUnit } from '../../../bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { YARD, footprint, townPlots } from '../plots.ts'

export interface Walked { looks: number; inside: number; near: number; at: string }

export function walked(attacker: FactionId, defender: FactionId, seed: number, trophies: number, errand: boolean): Walked {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies + 800, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: null, trophies: { attack: trophies + 800, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const boxes = townPlots(m.ground.layout).map(footprint)
  const out: Walked = { looks: 0, inside: 0, near: Infinity, at: '' }
  m.begin()
  let told = 0
  for (let t = 0; t < 600 && !m.result; t += 1 / 20) {
    m.step(1 / 20)
    m.events.length = 0
    if (errand && m.inner && t > told) {
      told = t + 9
      const units = m.inner.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
      units.forEach((u, i) => orderUnit(m.inner!, u.id, INNER_ZONE_IDS[(Math.floor(t / 9) + i) % INNER_ZONE_IDS.length]))
    }
    for (const f of m.figures()) {
      if (!f.alive || Math.abs(f.x) > YARD.x || Math.abs(f.z) > YARD.z) continue
      out.looks++
      for (const b of boxes) {
        const d = Math.hypot(Math.max(b.minX - f.x, 0, f.x - b.maxX), Math.max(b.minZ - f.z, 0, f.z - b.maxZ))
        if (d === 0) out.inside++
        if (d < out.near) {
          out.near = d
          out.at = `${f.x.toFixed(1)}, ${f.z.toFixed(1)} (${m.stage})`
        }
      }
    }
  }
  return out
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
if (argv[1]?.endsWith('walked.ts')) {
  const end = performance.now() + Number(argv[2] ?? 40) * 1000
  const from = Number(argv[3] ?? 1)
  const all: Walked = { looks: 0, inside: 0, near: Infinity, at: '' }
  let n = 0
  for (; performance.now() < end; n++) {
    const w = walked(FACTION_IDS[n % 4], FACTION_IDS[(n + 1 + (Math.floor(n / 4) % 3)) % 4], from * 1000 + n * 7, [400, 900, 1500, 2300][Math.floor(n / 2) % 4], n % 2 === 1)
    all.looks += w.looks
    all.inside += w.inside
    if (w.near < all.near) [all.near, all.at] = [w.near, w.at]
  }
  console.log(`${n} sieges, ${all.looks} places looked at, ${all.inside} in a house, nearest ${all.near.toFixed(2)} m at ${all.at}`)
}
