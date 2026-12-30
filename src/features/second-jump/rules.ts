// The shape of the second jump, as plain numbers. Every leg angle is a limb's pitch in the figure's own space, in degrees:
// 0 hangs straight down, + points ahead, - behind. The arms are told as pitches on top of the fighter's own guard. Pure.
import { MOVE } from '../../game/move.ts'

/** What a second jump sets, by place in its row. "Knee" is the leg that drives up, "push" the one that steps off the element
 *  underneath, and the arms on their sides. */
export const PART = {
  kneeThigh: 0, kneeShin: 1, pushThigh: 2, pushShin: 3,
  kneeUpper: 4, kneeFore: 5, pushUpper: 6, pushFore: 7,
  /** how far the chest leans ahead of the hips, and how far the toes point down, on top of what they do anyway */
  chest: 8, toes: 9,
} as const
export const PARTS = 10
/** the parts that are read off the pose; the others are added to it */
export const LEGS = 4

export const SECOND = {
  /** seconds to come into it, and to be out of it again where nothing else takes over */
  into: 0.13,
  out: 0.12,
  /** m/s down: on the way, and with the legs set for the ground (a second jump falls faster than a first) */
  falling: 6,
  ready: 13,
  /** m/s ahead: up to the first it goes straight up, from the second it is a stride in the air */
  stride: [2.5, 6],
  /** m/s backward at which the leg feels for the ground behind in full */
  back: 4,
  /** m/s down: a jump that goes on as a long fall is given back to the fall's own pose between these */
  fall: [18, 23],
} as const

type Keys = readonly (readonly number[])[]
/** The step off, the top, falling, just before the ground: straight up ... */
const UP: Keys = [
  [62, -42, -6, -14, -26, -34, -34, -40, 2, 22],
  [80, -22, 12, -66, 2, -4, -8, -10, 12, 12],
  [52, 2, 10, -60, 10, -14, 6, -18, 13, 4],
  [34, 0, 4, -34, -4, -14, -8, -12, 11, -8],
]
/** ... and out of a run: a long stride, the arms against the legs. */
const STRIDE: Keys = [
  [76, -20, -30, -46, -62, -50, 14, -6, 8, 20],
  [74, 8, -30, -80, -56, -48, 12, -8, 8, 14],
  [54, 14, -16, -78, -44, -40, 8, -10, 9, 4],
  [32, 6, -2, -72, -26, -24, 2, -10, 11, -6],
]
/** What going backward adds at the ground. */
const BACK: readonly number[] = [-8, 0, -20, -8, 0, 0, 0, 0, 4, 0]

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** Where in the jump: 0 at the step off, 1 at the top, 2 falling, 3 with the ground coming. Told by the rise and fall. */
export function stageOf(vy: number): number {
  if (vy > 0) return Math.max(0, 1 - vy / MOVE.doubleJumpSpeed)
  const down = -vy
  if (down < SECOND.falling) return 1 + down / SECOND.falling
  return 2 + Math.min(1, (down - SECOND.falling) / (SECOND.ready - SECOND.falling))
}

/** The jump's row at a stage, into `out`; `stride` and `back` 0..1. The pitches never stand still on the way: they pass
 *  through the rows, they do not rest in them. */
export function secondAt(out: Float64Array, stage: number, stride: number, back: number): void {
  const i = Math.min(2, Math.floor(stage))
  const t = Math.min(1, stage - i)
  const reach = stage > 1 ? smooth((stage - 1) / 2) * back : 0
  for (let p = 0; p < PARTS; p++) {
    const a = through(UP, i, p, t)
    out[p] = a + (through(STRIDE, i, p, t) - a) * stride + BACK[p] * reach
  }
}

/** A soft curve through the rows (its slope at a row is the way from the one before to the one after). */
function through(keys: Keys, i: number, p: number, t: number): number {
  const a = keys[i][p]
  const b = keys[i + 1][p]
  const m = i > 0 ? (b - keys[i - 1][p]) / 2 : b - a
  const n = i < 2 ? (keys[i + 2][p] - a) / 2 : b - a
  const s = b - a
  return a + t * (m + t * (3 * s - 2 * m - n + t * (m + n - 2 * s)))
}

/** How much of a stride a second jump is that goes `ahead` m/s where the figure faces. */
export function strideShare(ahead: number): number {
  return smooth((ahead - SECOND.stride[0]) / (SECOND.stride[1] - SECOND.stride[0]))
}

/** What is left of it in a long fall. */
export function fallShare(vy: number): number {
  return 1 - smooth((-vy - SECOND.fall[0]) / (SECOND.fall[1] - SECOND.fall[0]))
}
