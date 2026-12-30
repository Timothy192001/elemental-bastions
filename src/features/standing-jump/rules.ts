// The shape of a jump out of a stance, as plain numbers. Every leg angle is a limb's pitch in the figure's own space, in
// degrees: 0 hangs straight down, + points ahead, - behind. The arms are told as pitches on top of the fighter's own guard.
// Pure.
import { MOVE } from '../../game/move.ts'

/** What a jump sets, by place in its row. "Front" is the leg that stood in front, and the arm on its side. */
export const PART = {
  frontThigh: 0, frontShin: 1, rearThigh: 2, rearShin: 3,
  /** on top of the guard the fighter stood in */
  frontUpper: 4, frontFore: 5, rearUpper: 6, rearFore: 7,
  /** how far the chest leans ahead of the hips, and how far the toes point down, on top of what they do anyway */
  chest: 8, toes: 9,
} as const
export const PARTS = 10
/** the parts that are read off the pose; the others are added to it */
export const LEGS = 4

export const JUMP = {
  /** m/s ahead: up to the first a jump is all this one, from the second it is a jump out of a run and stays as it was */
  speed: [3.6, 5.6],
  /** the share of the speed that goes where the figure faces: from, whole (to the side and backward it is always this one) */
  ahead: [0.75, 0.95],
  /** seconds to come into it, and to be out of it again where nothing else takes over */
  into: 0.09,
  out: 0.12,
  /** the share of the launch speed down to which the legs are stretched in the push */
  push: 0.72,
  /** seconds in which the arms come back to the guard, whatever they did as the body left the ground */
  guard: 0.2,
  /** m/s down at which the legs are all set for the ground */
  ready: 8,
  /** m/s down: a jump that goes on as a long fall is given back to the fall's own pose between these */
  fall: [13, 18],
  /** m/s backward at which the rear leg reaches back in full */
  back: 4,
} as const

/** Push-off, the top of the jump, just before the ground. */
const KEYS: readonly (readonly number[])[] = [
  [14, -14, -12, -34, 0, 6, 4, 4, -2, 14],
  [70, -34, 32, -76, -12, 14, -20, 8, 13, 8],
  [36, 2, 4, -36, -4, -14, -12, -10, 11, -8],
]
/** What going backward adds at the ground: the rear leg feels for it behind the body. */
const BACK: readonly number[] = [-4, 0, -18, -6, 0, 0, 0, 0, 4, 0]

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** Where in the jump: 0 until the legs have pushed off, 1 at the top, 2 with the ground coming. Told by the rise and fall. */
export function stageOf(vy: number): number {
  return vy > 0 ? Math.max(0, 1 - vy / (MOVE.jumpSpeed * JUMP.push)) : 1 + Math.min(1, -vy / JUMP.ready)
}

/** The jump's row at a stage, into `out`; `back` 0..1: how much of it goes backward. */
export function jumpAt(out: Float64Array, stage: number, back: number): void {
  const late = stage >= 1
  const a = KEYS[late ? 1 : 0]
  const b = KEYS[late ? 2 : 1]
  const k = smooth(late ? stage - 1 : stage)
  const reach = late ? k * back : 0
  for (let i = 0; i < PARTS; i++) out[i] = a[i] + (b[i] - a[i]) * k + BACK[i] * reach
}

/** How much of a standing jump one at this speed is: `ahead` is the part of the speed (m/s) that goes where the figure faces.
 *  1 on the spot, at a walk, to the side and backward; 0 straight ahead at a run. */
export function standShare(speed: number, ahead: number): number {
  if (speed <= JUMP.speed[0]) return 1
  return 1 - smooth((speed - JUMP.speed[0]) / (JUMP.speed[1] - JUMP.speed[0])) *
    smooth((ahead / speed - JUMP.ahead[0]) / (JUMP.ahead[1] - JUMP.ahead[0]))
}

/** What is left of it in a long fall. */
export function fallShare(vy: number): number {
  return 1 - smooth((-vy - JUMP.fall[0]) / (JUMP.fall[1] - JUMP.fall[0]))
}
