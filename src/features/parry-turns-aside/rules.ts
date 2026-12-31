// Pure: how a fighter of each element turns a blow aside, and how much of it shows when. No three.js, no DOM.
import type { ElementId } from '../../game/elements.ts'
import { ease } from '../awakening-burst/rules.ts'

export const TURN = {
  /** the arm has swept the blow off its line after this long (s): the blow is on the guard as a parry begins ... */
  sweep: 0.15,
  /** ... stays out there until then, and is back in the guard at the end (s) */
  hold: 0.28,
  end: 0.56,
  /** the chest snaps this much further than where it stays, and has settled after `snap` (s) */
  over: 0.45,
  snap: 0.3,
  /** the shoulders never turn further than this from the foe, however far round the guard already stands (radians) */
  most: 0.75,
  /** any move, dash or blow has the body after this long (s): a counter comes straight out of a parry */
  yield: 0.08,
  /** how quickly the legs of somebody who sets off are the stride's (a second) */
  settle: 14,
} as const

type Way = readonly [number, number, number]
export interface Turn {
  /** how far the hips sink between the boots (m, on a leg of 0.86 m) */
  readonly sink: number
  /** the chest turns after the blow, to the side of the arm that sweeps; the face stays on the foe (radians) */
  readonly chest: number
  /** the trunk goes back from the blow (radians) */
  readonly back: number
  /** the arm that sweeps, upper and lower, as directions: x out to its own side, y up, z ahead */
  readonly upper: Way
  readonly fore: Way
  /** the other arm, x out to its own side as well */
  readonly upper2: Way
  readonly fore2: Way
  readonly hand: 'fist' | 'palm'
}

export const TURNS: Readonly<Record<ElementId, Turn>> = {
  // Stone: the weight drops, an upright forearm shoves the blow off; the other fist is loaded at the hip
  earth: { sink: 0.07, chest: 0.3, back: -0.03, upper: [0.68, -0.4, 0.62], fore: [0.26, 0.93, 0.26], upper2: [0.34, -0.78, -0.52], fore2: [-0.05, 0.12, 0.99], hand: 'fist' },
  // Flame: the lead arm whips out, the other fist is drawn back to strike
  fire: { sink: 0.035, chest: 0.36, back: 0.03, upper: [0.8, -0.3, 0.52], fore: [0.72, 0.42, 0.55], upper2: [0.4, -0.66, -0.64], fore2: [-0.12, 0.32, 0.94], hand: 'fist' },
  // Tide: both palms take the blow along and past
  water: { sink: 0.05, chest: 0.42, back: 0.02, upper: [0.86, -0.3, 0.42], fore: [0.8, 0.2, 0.56], upper2: [-0.12, -0.55, 0.82], fore2: [-0.62, 0.3, 0.72], hand: 'palm' },
  // Gale: an open hand lifts it up and over, the body slips away underneath
  air: { sink: 0, chest: 0.26, back: 0.1, upper: [0.72, 0.16, 0.67], fore: [0.42, 0.88, 0.24], upper2: [0.42, -0.84, -0.12], fore2: [0.3, -0.1, 0.95], hand: 'palm' },
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)

/** 0..1: how much of it is on the body `t` seconds after the blow met the guard. */
export function shown(t: number): number {
  if (t <= 0 || t >= TURN.end) return 0
  if (t < TURN.sweep) {
    const u = 1 - t / TURN.sweep
    return 1 - u * u
  }
  return 1 - ease(clamp01((t - TURN.hold) / (TURN.end - TURN.hold)))
}

/** The moment of the sweep in which `w` of it shows: where a second parry goes on from when it comes in the first. */
export const since = (w: number): number => TURN.sweep * (1 - Math.sqrt(1 - clamp01(w)))

/** 0..1: the snap past it, gone after `TURN.snap`. */
export function snap(t: number): number {
  if (t <= 0 || t >= TURN.snap) return 0
  return ease(clamp01(t < TURN.sweep ? t / TURN.sweep : 1 - (t - TURN.sweep) / (TURN.snap - TURN.sweep)))
}
