// An about-turn at a full sprint: the numbers, and when there is one (pure). What the legs do with them: turn.ts.
import type { CaptainState } from '../../game/captain.ts'

export const TURN = {
  /** as fast as this a moment ago, and still as fast as this when the stick goes the other way (m/s) */
  from: 5,
  still: 3.4,
  /** the wish points this much against the way they go (cosine), and the body has begun to turn (radians a second) */
  against: -0.6,
  spin: 1,
  /** how hard the game brakes, if it cannot be read yet (m/s2), and what is believed of it */
  brake: 57,
  brakes: [35, 90],
  /** seconds from the start until the outside boot is planted, and until the inside one is down */
  plant: 0.085,
  down: 0.095,
  /** where they are put: ahead of and behind the place where the body will stand still (share of the leg) */
  ahead: 0.29,
  behind: 0.42,
  /** how high the boots swing on the way there (m): the outside one, which may have the whole stride to go, and the inside one */
  swing: [0.15, 0.05],
  /** the knee that drives out of the turn: how much higher the inside boot comes than in the stride (m), and for how long (s) */
  drive: 0.2,
  drives: 0.24,
  /** how deep the hips go, against standing upright (share of the leg) */
  sink: 0.26,
  /** the trunk against the way they came (radians): into the brake, and out into the new sprint */
  lean: 0.44,
  /** ... of which the hips take this share; the head keeps upright by this much */
  hips: 0.35,
  neck: 0.6,
  /** the toes are turned in to the new way as the boots come down, and then follow the body at this distance (radians) */
  toes: [0.8, 1.2],
  twist: 0.65,
  /** the heel: of the boot behind as it comes down, and of the one that pushes off at full stretch (radians) */
  heel: 0.5,
  push: 0.85,
  /** the inside boot comes up when the new way is this fast (m/s); the outside one when its leg is this long (share) */
  lift: 1.6,
  long: 0.985,
  /** ... or when the body is as fast as this (m/s), or after so many seconds, whatever happened */
  gone: 7.2,
  most: 0.42,
  /** seconds: into the pose, a leg back into the stride, the trunk too, and all of it when something else needs the body */
  into: 0.075,
  /** for so long (s) a body that was in the middle of a stride's flight comes down no faster than this (m/s) */
  land: 0.16,
  fall: 3.6,
  stride: 0.12,
  rise: 0.16,
  quit: 0.07,
  /** the stride takes over this long before the inside boot lands (share of a stride) */
  early: 0.34,
} as const

/** Is this a match, and do the legs have the body to themselves? (The base's hero picks up speed gently, by design. A blow, a guard, a dodge, a jump, a fall is its own movement and nothing else.) */
export function free(state: string, s: CaptainState): boolean {
  return !s.calm && s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching && !s.charging && !s.blocking &&
    !s.stunned && !s.staggered && !s.pounding && s.comboStep < 0 && s.downT < 0 && s.dashT < 0 &&
    (state === 'loco' || state === 'pivot' || state === 'start')
}

/** The outside leg (0 left, 1 right) of a turn to the left (+1) or right (-1): the one on the side they came from half way
 *  round, so the only one that can stand ahead of the body before the turn and behind it after. */
export function outside(side: number): 0 | 1 {
  return side > 0 ? 1 : 0
}

/** The stride's clock as it takes over: on its way to where the other boot lands (the left one at 0, the right one at a half). */
export function strideAt(planted: 0 | 1): number {
  return (planted === 0 ? 0.5 : 1) - TURN.early
}
