// What hangs on the hooded warrior, and how each piece moves. Pure data, metres and radians, measured on character-forge's
// fighters as they are bound: feet at the origin, facing +z, the hips' joints at (0.11, 0.97, -0.04).
import type { LinkPreset } from './clothSpringChain.ts'

export type RobePart = 'skirt' | 'hem' | 'sash' | 'sashEnd' | 'hood' | 'hair'

export const ROBE_LINKS: Readonly<Record<RobePart, LinkPreset>> = {
  /** hip to knee: the heavy part of the coat */
  skirt: { speed: 12, damp: 0.6, inertia: 0.36, drag: 0.95, sag: 1.2, flutter: 0.32, out: 0.28, into: 0.04, side: 0.14 },
  /** below the knee: free, and later than what it hangs on */
  hem: { speed: 11, damp: 0.5, inertia: 0.42, drag: 1.25, sag: 1.6, flutter: 0.75, out: 0.34, into: 0.05, side: 0.22 },
  sash: { speed: 10, damp: 0.34, inertia: 0.6, drag: 1.3, sag: 2, flutter: 0.6, out: 0.7, into: 0.03, side: 0.5 },
  sashEnd: { speed: 9, damp: 0.26, inertia: 0.7, drag: 1.7, sag: 2.4, flutter: 1.2, out: 0.95, into: 0.04, side: 0.75 },
  /** it lies on the shoulders and round the head: a breath of movement, no more */
  hood: { speed: 14, damp: 0.55, inertia: 0.12, drag: 0.22, sag: 0.4, flutter: 0.1, out: 0.09, into: 0.015, side: 0.06 },
  hair: { speed: 15, damp: 0.34, inertia: 0.32, drag: 0.55, sag: 1.2, flutter: 0.35, out: 0.3, into: 0.06, side: 0.24 },
}

/** Where a panel's points are, from its hip joint: [to its own side, up, forward]. */
export const PANELS = [
  { name: 'front', place: 20, points: [[0.02, -0.32, 0.13], [0.03, -0.55, 0.12]] },
  { name: 'back', place: 160, points: [[0.02, -0.32, -0.12], [0.02, -0.55, -0.16]] },
] as const

/** The sash's tail lies on the front panel of the side it is tied at: its knot, its middle and its end, as above. */
export const SASH_POINTS = [[-0.05, -0.09, 0.16], [-0.05, -0.23, 0.17], [-0.06, -0.36, 0.18]] as const
/** Its bone has about a third of the tail's weight (`cloth-bones.ts`): it turns this much further, at most this far. */
export const SASH_GAIN = 2.6
export const SASH_MOST = 1.05

/** From the bone each hangs on, to its loose end: [left, up, forward]. */
export const HOOD_POINT = [0, -0.03, -0.12] as const
export const HAIR_POINT = [0, -0.07, -0.09] as const

/** The body cloth must stay out of: capsules between two joints, and how thick (m). */
export const BODY = {
  thigh: 0.125,
  calf: 0.1,
  trunk: 0.115,
  head: 0.085,
  /** a point made closer to the body than that keeps this share of its own distance */
  rest: 0.95,
} as const
