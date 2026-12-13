// Fluid strikes (Tim 13 Dec: "the very small details of the movement to make it more fluid in the attacks and
// the elements"), pure.
//
// A strike clip played at one even pace looks mechanical: the wind-up crawls at the speed of the blow. Real strikes
// gather, snap through the contact and ease out. `strikeWarp` re-times a strike clip so it starts and ends a little
// slower and passes the strike faster, without moving the strike itself (the bend still goes off on the frame the
// fist or foot arrives), and with no jump in speed anywhere, so cross-fades into and out of it stay smooth.
// `settleAt` is the weight going into the blow: the hips sink a little and the chest follows the strike through.

export const FLOW = {
  /** how much faster the clip runs through the strike (1 + warp) and slower at its ends (1 - warp) */
  warp: 0.34,
  /** a clip whose strike is this close to its start or end is not re-timed (nothing to gather or ease) */
  hitShare: [0.1, 0.9] as const,
  /** the hips' push down at the strike (m/s into captain.ts's landing-dip spring: about 2.5 cm) */
  dip: 0.5,
  /** kicks and stomps sink less: the standing leg already carries the body */
  legDip: 0.25,
  /** the chest's follow-through after the strike (radians forward), its rise and its fade (seconds) */
  lean: 0.055,
  leanRise: 0.06,
  leanFade: 0.3,
}

/** Seconds into a combo clip where its blow lands (the cut windows in captain.ts; kata from move-anim KATA_HIT). */
export const CUT_HIT: Record<string, number> = {
  Kata_Punch: 0.23,
  Punch_Cross: 0.27,
  Melee_Hook: 0.27,
  Kata_Palm: 0.27,
}

/**
 * The re-timed share of a strike clip: `u` the even-paced share played (0..1), `h` the strike's share (0..1).
 * f(0) = 0, f(h) = h, f(1) = 1, always rising; the pace is 1 - a at both ends and 1 + a at the strike, on both sides.
 */
export function strikeWarp(u: number, h: number, a = FLOW.warp): number {
  const x = Math.min(1, Math.max(0, u))
  if (h <= FLOW.hitShare[0] || h >= FLOW.hitShare[1]) return x
  if (x <= h) {
    const v = x / h
    return h * ((1 - a) * v + a * v * v)
  }
  const v = (x - h) / (1 - h)
  return h + (1 - h) * ((1 + a) * v - a * v * v)
}

/** The chest's follow-through, 0..1, `t` seconds after the strike landed (negative: not yet). */
export function settleAt(t: number): number {
  if (t < 0 || t > FLOW.leanRise + FLOW.leanFade) return 0
  if (t < FLOW.leanRise) {
    const k = t / FLOW.leanRise
    return k * k * (3 - 2 * k)
  }
  const k = 1 - (t - FLOW.leanRise) / FLOW.leanFade
  return k * k * (3 - 2 * k)
}

/** Where the blow lands in a combo cut, as seconds into the played window, or -1 if unknown. */
export function cutHit(clip: string, from: number, to: number, kata: Record<string, number>): number {
  const at = CUT_HIT[clip] ?? kata[clip]
  if (at === undefined || at <= from || at >= to) return -1
  return at - from
}
