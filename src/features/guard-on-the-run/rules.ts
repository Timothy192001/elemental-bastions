// A guard raised in the middle of a run: when that is so, and how the boot that brakes comes down (pure). How fast the game slows
// them down, and what a guard stops, is the game's.
import type { MotionInput } from '../../game/motion-types.ts'
import { running } from '../fighting-reversals/rules.ts'

export const PLANT = {
  /** whoever goes at least this fast as the guard comes up is running (m/s): a guard's own walk is 2.2 at most */
  run: 3,
  /** a body that is itself turned faster than this has no way to brake along (radians a second) */
  spin: 4,
  /** how hard the game brakes (m/s2), and what is left of the speed behind a guard (m/s) */
  brake: 60,
  walk: 2.2,
  /** seconds in which the run flows into the braking step; and for a stick pulled back, which has to come round sooner */
  flow: 0.15,
  back: 0.115,
  /** as if it had been in the air for so long (s): it may be set down wherever it comes down */
  lands: 0.3,
  /** the boot comes down so much further ahead than they will slide, and never further than this (share of the leg) */
  room: 0.1,
  most: 0.52,
  /** until they are this slow the legs brake the way they ran, whatever the stick says: one that lets go, and one that pulls
   *  another way (m/s); and no longer than so many seconds */
  still: 0.9,
  other: 2.3,
  long: 0.35,
  /** the boot is let go of when its leg would have to be this long (share; the hips give a little) */
  leg: 1.02,
  /** it turns on its ball when the body has come this much further round (radians), by this share of the rest a tick */
  twist: 0.6,
  turn: 0.3,
} as const

/** Does somebody who went at `was` m/s, whose legs do `state`, run into a guard that comes up now? */
export function runsIntoGuard(i: MotionInput, was: number, state: string, spin: number): boolean {
  return i.guard && i.grounded && !i.calm && !i.move && running(state) && Math.abs(spin) < PLANT.spin && was > PLANT.run
}

/** How far ahead of the hips the braking boot is to come down for somebody who goes at `v` m/s, on legs of `leg` metres. */
export function ahead(v: number, leg: number): number {
  const over = Math.max(0, v - PLANT.walk)
  return Math.min(PLANT.most * leg, (over * over) / (2 * PLANT.brake) + PLANT.room * leg)
}

/** Do the legs still brake the way they ran? `along`: how much of the stick points that way (-1..1), `wish`: how far it is pushed. */
export function brakesOn(v: number, wish: number, t: number): boolean {
  return t < PLANT.long && v > (wish < 0.15 ? PLANT.still : PLANT.other)
}
