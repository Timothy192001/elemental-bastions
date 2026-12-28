// How soldiers inside the walls move, with the feature and without, in whole sieges the computer plays against itself:
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-steady-ranks/lab/measure.ts [sieges]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import type { FeatureContext } from '../../types.ts'
import type { Inside } from '../ranks.ts'
import plugin from '../register.ts'

export interface Gauge {
  /** metres walked, and metres the boots missed them by (the stride is played by `pace` along `yaw`) */
  walked: number
  missed: number
  /** pictures of somebody on the move; those in which their speed changed by over 1.5 m/s */
  moving: number
  jolts: number
  /** pictures of a blow, and metres slid in them */
  blows: number
  slid: number
  /** how far off the place the siege reckons with (m), each picture */
  off: number[]
  /** pictures of somebody well inside a house */
  housed: number
  winner: string
  /** the siege's own books */
  books: string
}

export function gauge(attacker: FactionId, defender: FactionId, seed: number, trophies: number, dt = 1 / 60): Gauge {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const own = m as unknown as Inside
  const g: Gauge = { walked: 0, missed: 0, moving: 0, jolts: 0, blows: 0, slid: 0, off: [], housed: 0, winner: '', books: '' }
  const last = new Map<number, [number, number, number]>()
  let sum = 0
  let told = 0
  m.begin()
  for (let t = 0; t < 600 && !m.result; t += dt) {
    m.step(dt)
    told += m.events.length
    m.events.length = 0
    if (!m.inner) continue
    for (const row of own.innerBodies.values()) for (const { x, z, yaw, fig: f } of row.bodies) {
      sum = (sum * 31 + x * 7 + z * 3 + yaw) % 1e9
      const p = last.get(f.key)
      if (!p) {
        last.set(f.key, [f.x, f.z, 0])
        continue
      }
      const vx = (f.x - p[0]) / dt
      const vz = (f.z - p[1]) / dt
      const v = Math.hypot(vx, vz)
      if (v > 0.45 || p[2] > 0.45) {
        g.moving++
        if (Math.abs(v - p[2]) > 1.5) g.jolts++
      }
      if (own.buildings.some((b) => f.x > b.minX + 0.2 && f.x < b.maxX - 0.2 && f.z > b.minZ + 0.2 && f.z < b.maxZ - 0.2)) g.housed++
      g.off.push(Math.hypot(f.x - x, f.z - z))
      if (f.swing >= 0) {
        g.blows++
        g.slid += v * dt
      } else {
        g.walked += v * dt
        const pace = f.pace > 0.45 ? f.pace : 0
        g.missed += Math.hypot(vx - Math.sin(f.yaw) * pace, vz - Math.cos(f.yaw) * pace) * dt
      }
      last.set(f.key, [f.x, f.z, v])
    }
  }
  g.winner = m.result?.winner ?? '-'
  g.books = `${m.result?.winner} ${m.result?.reason} ${m.result?.stage1Time.toFixed(3)} ${m.result?.stage2Time.toFixed(3)} ${JSON.stringify(m.result?.fallen)} ${told} ${sum}`
  return g
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
if (argv[1]?.endsWith('measure.ts')) {
  const all = [false, true].map((on) => {
    const off = on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {}
    const t: Gauge = { walked: 0, missed: 0, moving: 0, jolts: 0, blows: 0, slid: 0, off: [], housed: 0, winner: '', books: '' }
    for (let i = 0; i < Number(argv[2] ?? 4); i++) {
      const g = gauge(FACTION_IDS[i % 4], FACTION_IDS[(i + 1 + (i >> 2) % 3) % 4], 11 + i * 13, i % 2 ? 2000 : 800)
      for (const k of ['walked', 'missed', 'moving', 'jolts', 'blows', 'slid', 'housed'] as const) t[k] += g[k]
      for (const o of g.off) t.off.push(o)
      t.books += `${g.books}\n`
    }
    off()
    t.off.sort((p, q) => p - q)
    console.log(on ? 'with   ' : 'without', `walked ${t.walked.toFixed(0)} m, missed by the boots ${((100 * t.missed) / t.walked).toFixed(1)}%, jolts ${((100 * t.jolts) / t.moving).toFixed(1)}% of pictures on the move,`,
      `blows ${t.blows}, in a house ${((100 * t.housed) / t.off.length).toFixed(2)}%, sliding ${(t.slid / (t.blows / 60)).toFixed(2)} m/s, off their place ${t.off[t.off.length >> 1].toFixed(2)} m (95%: ${t.off[Math.floor(t.off.length * 0.95)].toFixed(2)}, over 1.5 m: ${((100 * t.off.filter((o) => o > 1.5).length) / t.off.length).toFixed(1)}%, most ${t.off[t.off.length - 1].toFixed(2)})`)
    return t.books
  })
  console.log(all[0] === all[1] ? 'the sieges are the same, step for step' : 'THE SIEGES DIFFER')
}
