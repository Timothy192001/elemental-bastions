// The shape of a hurdle over a low wall, as plain numbers, and which wall is being crossed. Every pitch is a limb's in the
// figure's own space, in degrees: 0 hangs straight down, + points ahead, - behind. Pure.
import { VAULT, type LowObstacle } from '../../game/traverse.ts'

/** What a hurdle sets, by place in its row. "Lead" is the leg that goes over first, "trail" the one that pushes off. */
export const PART = {
  leadThigh: 0, leadShin: 1, trailThigh: 2, trailShin: 3,
  /** the arm on the side of the lead leg goes back, the other one reaches ahead with it */
  backUpper: 4, backFore: 5, frontUpper: 6, frontFore: 7,
  /** how far the chest leans ahead of the hips, on top of what it does anyway */
  chest: 8,
  /** how far the trailing thigh opens out to its own side */
  open: 9,
} as const
export const PARTS = 10
/** the parts that are limbs, read off the pose as well */
export const LIMBS = 8

export const HURDLE = {
  /** seconds to come into it from the stride, and to be out of it where something else needs the body */
  into: 0.1,
  out: 0.1,
  /** the stride's own swing goes on for about this long under it (s) */
  swing: 0.04,
  /** how much lower than a jump the hips cross, in leg lengths: a hurdler skims the wall */
  low: 0.34,
  /** from this share on the ball of a foot is kept this far off the ground until it is there (m) */
  near: 0.8,
  sole: 0.03,
  /** the player's body, as `findVault` is told it (m) */
  body: 0.55,
} as const

/** Shares of the way over at which the rows of `KEYS` hold. */
const AT = [0, 0.2, 0.42, 0.62, 0.82, 1] as const
const KEYS: readonly (readonly number[])[] = [
  // the push-off: the lead knee is on its way up, the other leg behind
  [74, -30, -34, -52, -40, 34, 34, 96, 8, 4],
  // the lead shin swings out over the wall
  [100, 34, -40, -74, -50, 26, 62, 104, 26, 16],
  // on top: the lead leg lies ahead, the trailing one folds and comes round the side
  [92, 74, -8, -98, -52, 24, 74, 96, 34, 52],
  // the lead leg comes down, the trailing knee is pulled through
  [66, 50, 40, -84, -30, 50, 46, 100, 27, 46],
  [42, 16, 72, -62, 0, 74, 6, 88, 15, 18],
  // the ground: on the ball of the lead foot, the other knee up for the next stride
  [27, -6, 80, -44, 26, 98, -30, 60, 9, 4],
]

export const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

const slope = (i: number, p: number): number =>
  i <= 0 || i >= AT.length - 1 ? 0 : (KEYS[i + 1][p] - KEYS[i - 1][p]) / (AT[i + 1] - AT[i - 1])

/** The hurdle's row at a share of the way over (0 the push-off, 1 the ground), into `out`: a soft curve through the rows,
 *  which never stands still on the way. */
export function hurdleAt(out: Float64Array, share: number): void {
  const s = share < 0 ? 0 : share > 1 ? 1 : share
  let i = 0
  while (i < AT.length - 2 && s >= AT[i + 1]) i++
  const w = AT[i + 1] - AT[i]
  const t = (s - AT[i]) / w
  for (let p = 0; p < PARTS; p++) {
    const a = KEYS[i][p]
    const d = KEYS[i + 1][p] - a
    const m = slope(i, p) * w
    const n = slope(i + 1, p) * w
    out[p] = a + t * (m + t * (3 * d - 2 * m - n + t * (m + n - 2 * d)))
  }
}

/** How far the hips are down at that share, 0..1. */
export function lowAt(share: number): number {
  return smooth(share / 0.5) * smooth((1 - share) / 0.5)
}

/**
 * The game says of a vault only that the body is off the ground. Which wall it is, and with it how high it will go, follows
 * from the rules it goes by (`findVault`, `vaultHeight` in traverse.ts): the wall next on the way. Metres at the top, or 0
 * when there is no such wall: then it is something else.
 */
export function peakOver(x: number, z: number, vx: number, vz: number, y: number, light: boolean, lows: readonly LowObstacle[]): number {
  const v = Math.sqrt(vx * vx + vz * vz)
  if (v < 1e-3) return 0
  const ux = vx / v
  const uz = vz / v
  let top = 0
  let ahead = Infinity
  for (let i = 0; i < lows.length; i++) {
    const w = lows[i]
    if (w.h < VAULT.minH || w.h > VAULT.maxH || w.r * 2 > VAULT.maxDepth) continue
    const dx = w.x - x
    const dz = w.z - z
    const t = dx * ux + dz * uz
    if (t <= 0 || t >= ahead || t - w.r - HURDLE.body > VAULT.ahead) continue
    if (Math.abs(dx * uz - dz * ux) > w.r + VAULT.side) continue
    ahead = t
    top = w.h
  }
  if (!top) return 0
  const peak = top + (light ? VAULT.air.lift : VAULT.lift)
  return y > 0 && y < peak ? peak : 0
}

/** How much of the way over is done at a height `y` of a crossing that goes `peak` high (`vaultHeight` the other way round).
 *  The ground covered would not do: a taller wall beside the low one pushes the body about on its way. */
export function shareAt(y: number, peak: number, falling: boolean): number {
  const half = Math.sqrt(Math.max(0, 1 - y / peak)) / 2
  return falling ? 0.5 + half : 0.5 - half
}

/** The leg that is on its way ahead when the other one pushes off (0 left, 1 right). `phase` is the stride's clock: the left
 *  foot comes down at 0, the right one at a half. */
export function leadLeg(phase: number): 0 | 1 {
  return phase >= 0.5 ? 0 : 1
}

/** The stride's clock a moment before the lead leg comes down. */
export function landingPhase(lead: 0 | 1): number {
  return lead === 0 ? 0.985 : 0.485
}
