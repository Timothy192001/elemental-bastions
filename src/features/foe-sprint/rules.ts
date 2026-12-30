// When another fighter's run is a sprint, and how much of one (pure). README.md.
import { ramp } from '../../game/motion-math.ts'

export const SPRINT = {
  /** m/s: from where to where it comes in, as it does for the player (`astra-ref-sprinter-airborne`) */
  speed: [3.95, 5.1],
  /** the cosine between the way they go and the way they face: a run on a slant is another gait */
  ahead: [0.8, 0.98],
  /** seconds of a steady run until arms, knees and trunk are a sprinter's, and until they are let go of */
  settle: 0.3,
  leave: 0.1,
  /** seconds in which it is laid on when the legs get the body back from a jump, a dodge or a blow */
  join: 0.16,
  /** seconds in which what was laid on runs out under a guard, a dodge, a jump or a blow taken */
  rest: 0.12,
  /** m/s: a body caught in flight by a stop or a guard comes down no faster than from the first to the second, as it falls (m/s each second) */
  fall: [0.6, 2.2],
  pull: 12,
  /** ... and is looked after for so long (s) */
  caught: 0.25,
  /** a run is steady while it goes where they want to (cosine) and its speed changes by less than this ((m/s each second), squared) */
  true: 0.85,
  push: 36,
  /** a picture that comes later than this (s) is no stride: a body out of view is posed six times a second */
  late: 0.1,
  /** m: whoever stands nearer to the player's middle than the first may be the player; further off than the second, nobody is */
  mine: 0.06,
  other: 0.3,
  /** seconds a sprint's pose is still handed over once it has ended */
  after: 0.5,
} as const

/** How much of a sprint it is (0..1) at `v` m/s, `ahead` the cosine between the way they go and the way they face. */
export const stride = (v: number, ahead: number): number =>
  ramp(v, SPRINT.speed[0], SPRINT.speed[1]) * ramp(ahead, SPRINT.ahead[0], SPRINT.ahead[1])

/** `at` (0..1) one tick on: up while the run is steady, down faster while it is not. */
export function settle(at: number, steady: boolean, dt: number): number {
  return steady ? Math.min(1, at + dt / SPRINT.settle) : Math.max(0, at - dt / SPRINT.leave)
}

/** What is left of a sprint's pose at `t` seconds after something else took the body over: 1 to 0, level at both ends. */
export function left(t: number): number {
  const u = t / SPRINT.rest
  return u >= 1 ? 0 : u <= 0 ? 1 : (1 + 2 * u) * (1 - u) * (1 - u)
}

/** How fast a body caught in flight may come down, `t` seconds after (m/s). */
export const falls = (t: number): number => Math.min(SPRINT.fall[1], SPRINT.fall[0] + SPRINT.pull * t)
