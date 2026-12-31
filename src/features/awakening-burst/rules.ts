// Pure: what a body does as its Awakening begins, by element, and how much of it shows when. No three.js, no DOM.
import type { ElementId } from '../../game/elements.ts'

export const BURST = {
  /** The shock rolls out in the very tick an Awakening begins, so the body is open at once (s) ... */
  open: 0.11,
  /** ... stays open until then, and is back in its guard at the end (s). The flash of the shock hides them for the first 0.35 s,
   *  seen from behind: a shorter pose would be over as they come out of it. */
  hold: 0.8,
  end: 1.4,
  /** the first snap goes this much further than the pose that is held, and has settled into it after `snap` (s) */
  over: 0.3,
  snap: 0.34,
  /** on the move it is over this much sooner: the arms are needed for the stride */
  hurry: 1.4,
  /** m/s: up to `stand` they stand, from `run` on the legs and the hips are the stride's alone */
  stand: 0.4,
  run: 1.6,
  /** how quickly the one becomes the other (a second) */
  settle: 14,
  /** any move, guard or blow has the body after this long (s) */
  yield: 0.12,
} as const

type Way = readonly [number, number, number]
export interface Shape {
  /** how far the hips sink between the boots, which stay where they are (m, on a leg of 0.86 m); below 0: drawn up tall */
  readonly sink: number
  /** the chest thrown open: the trunk back (radians) */
  readonly open: number
  /** the left arm, upper and lower, as directions: x out to its side, y up, z ahead. The right one mirrors it. */
  readonly upper: Way
  readonly fore: Way
  readonly hand: 'fist' | 'palm'
}

export const SHAPES: Readonly<Record<ElementId, Shape>> = {
  // Stone: the weight drops into the ground, both fists haul up what comes out of it
  earth: { sink: 0.17, open: 0.1, upper: [0.95, -0.12, 0.1], fore: [0.34, 0.92, 0.2], hand: 'fist' },
  // Flame: the chest thrown open, both fists flung back and down
  fire: { sink: 0.1, open: 0.24, upper: [0.72, -0.55, -0.5], fore: [0.8, -0.6, 0.05], hand: 'fist' },
  // Tide: both arms sweep out wide and lift what they hold
  water: { sink: 0.12, open: 0.13, upper: [0.92, -0.36, 0.2], fore: [0.62, 0.5, 0.6], hand: 'palm' },
  // Gale: drawn up tall, the arms rise with the wind
  air: { sink: -0.018, open: 0.18, upper: [0.86, 0.34, 0.02], fore: [0.5, 0.86, 0.1], hand: 'palm' },
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)
export const ease = (u: number): number => u * u * (3 - 2 * u)

/** 0..1: how much of the pose is on the body `t` seconds after it began. */
export function shown(t: number): number {
  if (t <= 0 || t >= BURST.end) return 0
  if (t < BURST.open) {
    const u = 1 - t / BURST.open
    return 1 - u * u
  }
  return 1 - ease(clamp01((t - BURST.hold) / (BURST.end - BURST.hold)))
}

/** 0..1: the snap past the pose, gone after `BURST.snap`. */
export function snap(t: number): number {
  if (t <= 0 || t >= BURST.snap) return 0
  const u = t < BURST.open ? t / BURST.open : 1 - (t - BURST.open) / (BURST.snap - BURST.open)
  return ease(clamp01(u))
}

/** 1 for somebody who stands, 0 for somebody who walks fast or runs. */
export const standing = (speed: number): number => 1 - ease(clamp01((speed - BURST.stand) / (BURST.run - BURST.stand)))
