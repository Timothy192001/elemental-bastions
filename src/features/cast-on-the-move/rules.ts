// Whose legs a skill thrown on the move has, and how the pelvis turns into it over a stride that goes on (pure). README.md has the why.
import { springTo, wrap, type Spring } from '../../game/motion-math.ts'

export const WALK = {
  /** the game gives the legs back to the walk this far before they count as walking (of 1), slower than this (m/s) they stand, and
   *  faster than this is a dash or a throw, no walk */
  legs: 0.02,
  least: 0.5,
  most: 10,
  /** at the first speed (m/s) and below, the skill's own planted legs stand; from the second on the walk has all of them */
  stand: 0.2,
  whole: 0.6,
  /** how far the pelvis turns on the legs that go on under it (radians); less leaves the hands of a skill that spins behind it */
  joint: 0.8,
}

/** What is known of one body from tick to tick. */
export interface Gait {
  /** a skill has the arms and the legs walk on under it */
  on: boolean
  /** the pelvis against the legs (radians to the left) */
  readonly turn: Spring
  /** how long ago the pose that is being made was (s) */
  back: number
}
export const makeGait = (): Gait => ({ on: false, turn: { x: 0, v: 0 }, back: 0 })

/** Whether the legs walk under a skill: `legs` is how much of them the game says it leaves to the walk, `lift` how high it holds the
 *  body (somebody who hovers does not walk). */
export const walksUnder = (legs: number, lift: number, speed: number, grounded: boolean): boolean =>
  grounded && legs > WALK.legs && lift < 0.02 && speed > WALK.least && speed < WALK.most

/** The hips' own law (`turnHips`, src/game/motion-graph.ts): the waist gives `twist` between hips and chest, and what is left takes
 *  the hips along. Here that is the pelvis alone, on legs that keep to their way. `hip`: how the legs are turned. */
export function turnPelvis(turn: Spring, on: boolean, hip: number, chest: number, twist: number, ease: number, dt: number): void {
  let to = 0
  if (on) {
    const now = hip + turn.x
    // (counted from where it is now: a chest that swings right round must not send it the other way about)
    const off = wrap(chest - now) + now - hip
    if (off > twist) to = Math.min(off - twist, WALK.joint)
    else if (off < -twist) to = Math.max(off + twist, -WALK.joint)
  }
  springTo(turn, to, ease, dt)
}
