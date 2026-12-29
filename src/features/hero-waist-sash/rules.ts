// The numbers of the hero's waist sash: how it hangs, what it keeps clear of, its dyes. Pure.
import type { ElementId } from '../../game/elements.ts'

/** One tail: rows down its length, corners across its width. */
export const ROWS = 18
export const COLS = 9
/** The knot at the hip: corners round it, and from one end of it to the other. */
export const KNOT_ROUND = 12
export const KNOT_RINGS = 7

export const TAILS = [
  /** m long; how far it leans to its side per m; s it trails behind the wind and the run; rad it has turned at its tip;
   *  where its folds begin; m its hem is cut on the slant */
  { length: 0.72, splay: 0.1, lag: 0, twist: 0.5, phase: 0.4, slant: 0.035 },
  { length: 0.55, splay: -0.12, lag: 0.07, twist: -0.65, phase: 2.3, slant: -0.03 },
] as const

export const SASH = {
  /** m from the pelvis joint to the knot: to the left, up, back */
  left: 0.13,
  up: 0.07,
  back: 0.155,
  /** half as wide, m: gathered in the knot, and let out; the share of its length it takes to open */
  narrow: 0.017,
  wide: 0.054,
  opens: 0.32,
  /** m the folds are deep at the knot and at the hem, and folds across the width */
  deep: 0.015,
  shallow: 0.006,
  folds: 1.7,
  /** m kept from the middle of a thigh, a shin and the seat, cloth over them included */
  thigh: 0.125,
  shin: 0.09,
  seat: 0.165,
  /** s: a leg pushes the cloth away at once, the cloth comes back in its own time */
  out: 0.012,
  home: 0.09,
  /** m over the ground */
  hem: 0.015,
} as const

/** Dye, trim and the thread in it: sRGB. Deep enough to be cloth in the sun, bright enough to be told apart. */
export const DYES: Readonly<Record<ElementId, { cloth: number; trim: number; thread: number }>> = {
  fire: { cloth: 0x9c2320, trim: 0x3a1512, thread: 0xd9a24a },
  water: { cloth: 0x2a6796, trim: 0x15304f, thread: 0xcfe3ea },
  earth: { cloth: 0x4c7a45, trim: 0x2b3d26, thread: 0xc9a35c },
  air: { cloth: 0xd69c45, trim: 0x8a5526, thread: 0xf6ead0 },
}
