// A siege's road as numbers (pure): where on it a corner of its strip lies, and what each land's road is like.
import type { FactionId } from '../../bases/core/index.ts'

/** Corners in a row across the road, as `siege-world.ts` `buildField` lays them. */
export const ACROSS = 5
/** Two rows of one road are never this far apart (m): there the next road begins. */
const JUMP = 5

export const ROAD = {
  /** The wheels run this far from the middle, in ruts so wide and so deep (m). `astra-siege-long-approach-garrison` lays two
   *  thin dark tracks at the same place on the first 80 m: they lie in these. */
  gauge: 1.07,
  rut: 0.27,
  deep: 0.075,
  /** How far the ruts wander (m). */
  wander: 0.16,
  /** Boot prints: one a cell of so many metres across and along, and how deep (m). */
  print: { across: 0.46, along: 0.72, deep: 0.02 },
  /** Prints are drawn up to here, and fade before it (m from the camera). */
  near: [9, 17],
} as const

/** The soil's tone lies on the strip (the siege's own); here is how wet the ruts are, and how much grass is left between them. */
export const LANDS: Readonly<Record<FactionId, { wet: number; grass: number; light: number }>> = {
  stone: { wet: 0.55, grass: 0.75, light: 1 },
  tide: { wet: 1, grass: 0.6, light: 0.9 },
  flame: { wet: 0, grass: 0, light: 1 },
  gale: { wet: 0.2, grass: 0.8, light: 1 },
}

export interface Laid {
  /** For each corner: metres to the side of the middle, metres down the road, how near the edge (-1..1), and which road. */
  at: Float32Array
  /** For each corner: which way "to the side" is (x, z). */
  side: Float32Array
}

/** Reads the road back from its strip: rows of five corners, one road after the other. Null when it is no such strip. */
export function layOut(pos: ArrayLike<number>): Laid | null {
  const rows = pos.length / 3 / ACROSS
  if (!Number.isInteger(rows) || rows < 2) return null
  const at = new Float32Array(rows * ACROSS * 4)
  const side = new Float32Array(rows * ACROSS * 2)
  let along = 0
  let road = 0
  for (let r = 0; r < rows; r++) {
    const o = r * ACROSS * 3
    const mid = o + 6
    if (r) {
      const step = Math.hypot(pos[mid] - pos[mid - ACROSS * 3], pos[mid + 2] - pos[mid + 2 - ACROSS * 3])
      if (step > JUMP) {
        road++
        along = 0
      } else along += step
    }
    const ex = pos[o + 9] - pos[o + 3]
    const ez = pos[o + 11] - pos[o + 5]
    const l = Math.hypot(ex, ez)
    if (!(l > 0.1)) return null
    for (let k = 0; k < ACROSS; k++) {
      const x = pos[o + k * 3] - pos[mid]
      const z = pos[o + k * 3 + 2] - pos[mid + 2]
      const i = r * ACROSS + k
      at.set([(x * ex + z * ez) / l, along, [-1, -0.55, 0, 0.55, 1][k], road], i * 4)
      side.set([ex / l, ez / l], i * 2)
    }
  }
  return { at, side }
}
