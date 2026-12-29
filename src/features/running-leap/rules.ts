// The shape of a leap out of a run, as plain numbers. Every angle is a limb's pitch in the figure's own space, in degrees:
// 0 hangs straight down, + points ahead, - behind. Pure.
import { MOVE } from '../../game/move.ts'

/** What a leap sets, by place in its row. */
export const PART = {
  leadThigh: 0, leadShin: 1, trailThigh: 2, trailShin: 3,
  /** the arm on the side of the leg in front goes back, the other one ahead, as in a stride */
  backUpper: 4, backFore: 5, frontUpper: 6, frontFore: 7,
  /** how far the chest leans ahead of the hips, on top of what it does anyway */
  chest: 8,
} as const
export const PARTS = 9

export const LEAP = {
  /** m/s: below the first a jump stays as it was, from the second it is all leap */
  speed: [3.6, 5.6],
  /** the share of the speed that goes where the figure faces: from, whole (a jump to the side or back is no leap) */
  ahead: [0.75, 0.95],
  /** seconds to come into it, and to be out of it again where nothing else takes over */
  into: 0.12,
  out: 0.1,
  /** m/s down at which the legs are all set for the ground */
  ready: 7,
} as const

/** Push-off, the top of the leap, just before the ground. */
const KEYS: readonly (readonly number[])[] = [
  [76, -20, -26, -48, -54, 32, 40, 124, 9],
  [72, 14, -32, -84, -46, 38, 34, 114, 7],
  [31, 10, 2, -84, -26, 60, 22, 106, 10],
]

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** Where in the leap: 0 at the push-off, 1 at the top, 2 with the ground coming. Told by the rise and fall, so a short hop
 *  goes through all of it as a long one does. */
export function stageOf(vy: number): number {
  return vy > 0 ? Math.max(0, 1 - vy / MOVE.jumpSpeed) : 1 + Math.min(1, -vy / LEAP.ready)
}

/** The leap's pitches at a stage, into `out`. */
export function leapAt(out: Float64Array, stage: number): void {
  const late = stage >= 1
  const a = KEYS[late ? 1 : 0]
  const b = KEYS[late ? 2 : 1]
  const k = smooth(late ? stage - 1 : stage)
  for (let i = 0; i < PARTS; i++) out[i] = a[i] + (b[i] - a[i]) * k
}

/** How much of a leap a jump at this speed is: `ahead` is the part of the speed (m/s) that goes where the figure faces. */
export function leapShare(speed: number, ahead: number): number {
  if (speed < LEAP.speed[0]) return 0
  return smooth((speed - LEAP.speed[0]) / (LEAP.speed[1] - LEAP.speed[0])) *
    smooth((ahead / speed - LEAP.ahead[0]) / (LEAP.ahead[1] - LEAP.ahead[0]))
}

/** The leg that is on its way ahead when the other one pushes off (0 left, 1 right): the one whose turn it is to land next.
 *  `phase` is the stride's clock: the left foot comes down at 0, the right one at a half. */
export function leadLeg(phase: number): 0 | 1 {
  return phase >= 0.5 ? 0 : 1
}

/** The stride's clock a moment before the leg in front comes down. */
export function landingPhase(lead: 0 | 1): number {
  return lead === 0 ? 0.985 : 0.485
}
