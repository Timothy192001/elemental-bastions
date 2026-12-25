// The city beyond the starter yard's walls, as numbers (pure): streets of houses that rise away from the walls, towers
// among them, a great keep behind the Citadel, and the outer city wall round it all. Nobody ever walks there.
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import type { CityQuality } from '../../bases/integration/city-details/plan.ts'

export type SkylineKind = 'house' | 'hall' | 'tower' | 'keep' | 'rampart'
/** Each is drawn, or left out, as one. */
export type Quarter = 'west' | 'east' | 'back' | 'front'

export interface SkylineBuilding {
  kind: SkylineKind
  quarter: Quarter
  x: number
  z: number
  /** along x and z */
  w: number
  d: number
  /** to the eaves */
  h: number
  /** the side with its lit windows, towards the yard: unit steps along x and z */
  face: readonly [number, number]
  /** 0..1 */
  roll: number
}

export const SKYLINE = {
  /** nothing nearer than this to the walls' outer face (x 40, z 43) */
  clear: 5,
  /** the outer city wall */
  ring: { x: 90, back: -80, front: 108, h: 11, t: 4 },
  /** the quarter outside the War Gate and its ramparts: another module's ground */
  quarter: { x: 44, z0: 40, z1: 90 },
  /** where the land begins to rise */
  land: 134,
} as const

/** rows along the yard's sides: how far out, how high to the eaves [least, more], metres along each lot */
const ROWS = [
  { out: 15, h: [7.6, 2.6], lot: 12.5, towers: 0.14 },
  { out: 28, h: [10.5, 4], lot: 14, towers: 0.25 },
  { out: 41, h: [14.5, 5], lot: 16, towers: 0.42 },
] as const

export function planSkyline(faction: FactionId, seed: number, quality: CityQuality): SkylineBuilding[] {
  const rnd = makeRng(seed * 4099 + FACTION_IDS.indexOf(faction) * 577 + 13)
  const out: SkylineBuilding[] = []
  // a phone sees every other house of the hindmost rows
  const thin = quality === 'low'
  const row = (quarter: Quarter, from: number, to: number, r: (typeof ROWS)[number], at: (s: number) => { x: number; z: number; face: readonly [number, number] }, i: number): void => {
    for (let s = from, n = 0; s < to; n++) {
      const lot = r.lot * (0.85 + rnd() * 0.35)
      const tower = rnd() < r.towers
      const gap = 1.2 + rnd() * 3.2
      const deep = 7 + rnd() * 2.6
      const h = r.h[0] + rnd() * r.h[1]
      const roll = rnd()
      if (s + lot > to) break
      const p = at(s + lot / 2)
      s += lot
      if (thin && i > 0 && n % 2) continue
      const long = lot - gap
      const size = tower ? [6, 6] : p.face[0] ? [deep, long] : [long, deep]
      out.push({ kind: tower ? 'tower' : roll > 0.72 && i > 0 ? 'hall' : 'house', quarter, ...p, w: size[0], d: size[1], h: tower ? h + 7 + roll * 6 : h, roll })
    }
  }
  ROWS.forEach((r, i) => {
    for (const side of [-1, 1]) row(side < 0 ? 'west' : 'east', -48 + i * 2, 96 - i * 4, r, (z) => ({ x: side * (40 + r.out), z, face: [-side, 0] }), i)
    if (i < 2) row('back', -44, 44, r, (x) => ({ x, z: -40 - r.out, face: [0, 1] }), i)
  })
  // through the gate and over the homes outside it: the far side of the city
  row('front', -40, 40, ROWS[2], (x) => ({ x, z: 97, face: [0, -1] }), 0)
  // landmarks: the great keep in the gate's own line, and two lesser ones over the sides
  const clearing = (k: SkylineBuilding): void => {
    for (let j = out.length - 1; j >= 0; j--) {
      const b = out[j]
      if (Math.abs(b.x - k.x) < (b.w + k.w) / 2 + 0.5 && Math.abs(b.z - k.z) < (b.d + k.d) / 2 + 0.5) out.splice(j, 1)
    }
    out.push(k)
  }
  clearing({ kind: 'keep', quarter: 'back', x: 0, z: -67.5, w: 22, d: 15, h: 25, face: [0, 1], roll: 0.5 })
  clearing({ kind: 'keep', quarter: 'west', x: -76, z: -8, w: 14, d: 17, h: 20, face: [1, 0], roll: 0.2 })
  clearing({ kind: 'keep', quarter: 'east', x: 76, z: 26, w: 14, d: 17, h: 21, face: [-1, 0], roll: 0.8 })
  // the outer wall
  const { ring } = SKYLINE
  const mid = (ring.front + ring.back) / 2
  const len = ring.front - ring.back
  for (const side of [-1, 1]) out.push({ kind: 'rampart', quarter: side < 0 ? 'west' : 'east', x: side * ring.x, z: mid, w: ring.t, d: len, h: ring.h, face: [-side, 0], roll: 0.5 })
  out.push({ kind: 'rampart', quarter: 'back', x: 0, z: ring.back, w: ring.x * 2, d: ring.t, h: ring.h, face: [0, 1], roll: 0.5 })
  out.push({ kind: 'rampart', quarter: 'front', x: 0, z: ring.front, w: ring.x * 2, d: ring.t, h: ring.h, face: [0, -1], roll: 0.5 })
  return out
}
