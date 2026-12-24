// How high the floor is drawn outside the gate (pure). Inside the walls it lies flat at 0; the outer quarter's streets are
// slabs a hand high between kerbs (district-composer's `drawRoads`), and boots told the floor is at 0 sank into them.
// Tested against the drawn meshes in floor.test.ts.
import { distanceToRoad, type DensityTier, type PlannedRoad } from '../../city-details/district-composer/index.ts'

/** as `drawRoads` lays them (m): a street's edge, how much higher each next one lies, its camber; a kerb's top, half its
 *  width at the foot and at the top; the body goes up onto a street over so much ground, not in one step */
const ROAD = { edge: 0.03, next: 0.008, camber: 0.05, kerb: [0.13, 0.1], top: 0.12, highTop: 0.13, highHalf: 0.09, ramp: 0.45 } as const

export interface CityFloor {
  /** what the boots stand on */
  drawn(x: number, z: number): number
  /** what carries the body and the camera: the same without the kerbs, and with no step at a street's edge */
  body(x: number, z: number): number
}

export const FLAT_FLOOR: CityFloor = { drawn: () => 0, body: () => 0 }

interface Strip { x: number; z: number; dx: number; dz: number; length: number; half: number; edge: number; kerbs: [boolean, boolean] }

export function cityFloor(roads: readonly PlannedRoad[], density: DensityTier): CityFloor {
  const low = density === 'low'
  const strips: Strip[] = roads.flatMap((r, n) =>
    r.line.slice(1).map((b, i) => {
      const a = r.line[i]
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const kerb = (side: PlannedRoad['left']): boolean => {
        const mx = (side[i].x + side[i + 1].x) / 2
        const mz = (side[i].z + side[i + 1].z) / 2
        return !roads.some((o) => o !== r && distanceToRoad(o, mx, mz) < 0.3)
      }
      return { x: a.x, z: a.z, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length, length, half: r.width / 2, edge: ROAD.edge + n * ROAD.next, kerbs: [kerb(r.left), kerb(r.right)] }
    }))
  // (the camber as it is drawn: flat pieces between two or four lines)
  const parts = low ? 2 : 4
  const arch = (k: number): number => ROAD.camber * (1 - (k * 2 - 1) ** 2)
  const camber = (k: number): number => {
    const i = Math.min(parts - 1, Math.floor(k * parts))
    return arch(i / parts) + (arch((i + 1) / parts) - arch(i / parts)) * (k * parts - i)
  }
  const [foot, narrow] = density === 'high' ? [ROAD.kerb[0], ROAD.highHalf] : ROAD.kerb
  const top = density === 'high' ? ROAD.highTop : ROAD.top
  return {
    drawn(x, z) {
      let h = 0
      for (const s of strips) {
        const along = (x - s.x) * s.dx + (z - s.z) * s.dz
        if (along < 0 || along > s.length) continue
        // (across to the left, as `planRoad` has it)
        const across = (x - s.x) * s.dz - (z - s.z) * s.dx
        const off = Math.abs(across)
        if (off <= s.half) h = Math.max(h, s.edge + camber((1 - across / s.half) / 2))
        const out = Math.abs(off - s.half)
        if (out < foot && s.kerbs[across > 0 ? 0 : 1]) h = Math.max(h, top * Math.min(1, (foot - out) / (foot - narrow)))
      }
      return h
    },
    body(x, z) {
      let h = 0
      for (const s of strips) {
        const along = (x - s.x) * s.dx + (z - s.z) * s.dz
        const beyond = Math.max(0, -along, along - s.length)
        const off = Math.abs((x - s.x) * s.dz - (z - s.z) * s.dx)
        const out = Math.hypot(beyond, Math.max(0, off - s.half))
        if (out >= ROAD.ramp) continue
        const on = s.edge + (off < s.half ? camber((1 - off / s.half) / 2) : 0)
        h = Math.max(h, on * (1 - out / ROAD.ramp))
      }
      return h
    },
  }
}
