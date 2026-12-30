// A boot that comes down while its fighter runs on a slant: when it is taken in hand, and the way it goes (pure). README.md.
import { ramp, smooth } from '../../game/motion-math.ts'

export const LANDING = {
  /** m/s: from where to where it comes in. Below it the jog's own clips land cleanly; the sprint's, mixed in from here on, hang
   *  a boot over the floor before it stands */
  speed: [4.6, 4.9],
  /** the cosine between the way they go and the way they face. Straight ahead is the settled run, with layers of its own that
   *  fade out between just these two (`astra-ref-sprinter-airborne`, `sprint-smooth-bounce`): nothing is done above the second */
  straight: [0.8, 0.98],
  /** ... and sideways is the sidestep, which `duel-sidestep-footwork` looks after: nothing below the first */
  aside: [0.2, 0.32],
  /** the last share of a stride before a boot stands in which it is led down */
  last: 0.2,
  /** how finely that share is searched for the moment it stands */
  looks: 10,
  /** the share of the way down over which what is laid on comes in, and from which on the library's own way takes over, so that
   *  the boot stands just where it would have stood */
  into: 0.25,
  over: 0.72,
  /** m: a boot is never led further than this from the library's own way */
  most: 0.16,
  /** seconds in which it comes in, and in which a rest of it goes when a boot stands sooner than was foreseen */
  ease: 0.15,
  gone: 0.03,
  /** m: less than this is let go at once by a boot that stands */
  rest: 0.05,
  /** a stride counts as like the last one while its way has turned less than this (cosine) */
  same: 0.94,
  /** a frame longer than this is no stride to be followed (s) */
  long: 0.06,
} as const

/** How much of it there is (0..1) at `v` m/s, `ahead` the cosine between the way they go and the way they face. */
export const slant = (v: number, ahead: number): number =>
  ramp(v, LANDING.speed[0], LANDING.speed[1]) * (1 - ramp(ahead, LANDING.straight[0], LANDING.straight[1])) * ramp(ahead, LANDING.aside[0], LANDING.aside[1])

/** How high a boot is at `s` (0..1 of its way down), from `h` metres on: down once, without a stop, and softly at the floor. */
export const height = (h: number, s: number): number => h * (1 - smooth(Math.min(1, Math.max(0, s))))

/**
 * How far ahead of the hips a boot is at `s` (0..1): from `from` metres, where it was furthest out and at rest under the body,
 * to `to`, where it stands and the body goes over it at `by` metres in the whole of that time.
 */
export function reach(from: number, to: number, by: number, s: number): number {
  const k = Math.min(1, Math.max(0, s))
  const a = k * k
  const b = a * k
  return from * (2 * b - 3 * a + 1) + to * (3 * a - 2 * b) - by * (b - a)
}
