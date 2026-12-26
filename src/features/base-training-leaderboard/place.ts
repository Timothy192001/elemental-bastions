// Where the plaque stands (pure): at the way into the starter base's training yard, on its near side, turned to whoever
// comes from the plaza. The test holds it against everything solid in the four starter bases.
import type { PolyCollider } from '../../bases/walker/index.ts'

export const SPOT = { x: 13.2, z: -9.7, yaw: Math.atan2(-1, 0.45) } as const

/** Metres: the carved face, its middle above the ground, and what is solid (half the width, half the depth, the height). */
export const FACE = { w: 2.7, h: 1.8, y: 1.98 } as const
export const HALF = { w: 1.58, d: 0.24 } as const
export const HEIGHT = 3.31

const [sin, cos] = [Math.sin(SPOT.yaw), Math.cos(SPOT.yaw)]
/** From the plaque's own ground (its front is +z) to the yard's. */
export const toYard = (x: number, z: number): readonly [number, number] => [SPOT.x + x * cos + z * sin, SPOT.z - x * sin + z * cos]

export const SOLID: PolyCollider = {
  kind: 'poly', height: HEIGHT,
  points: ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([x, z]) => toYard(x * HALF.w, z * HALF.d)),
}
