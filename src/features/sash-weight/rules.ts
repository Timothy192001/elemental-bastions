// The numbers of the sash's weight. Pure.

export const CLOTH = {
  /** m/s², down */
  gravity: 9.81,
  /** per m: how hard the air takes a tail that hangs across it (half its density x 1.2 over 0.75 kg of doubled wool a m²) */
  across: 0.96,
  /** the same along the tail: air slides by, and hardly drags */
  along: 0.05,
  /** per s: what the folds swallow of a swing */
  damp: 1.6,
  /** how far a joint may fold: the least distance between two links' ends, in links */
  fold: 1.55,
  /** the ripple that runs down a tail in a stream of air: its push as a share of the stream's, its beat (rad/s, and more
   *  per m/s), and how much later it comes a link further down (rad) */
  ripple: 0.55,
  beat: 5,
  faster: 2.7,
  later: 0.62,
  /** m/s of air at which the ripple is whole */
  full: 5,
} as const

/** s of one step of the sum, and the most steps in a frame */
export const STEP = 1 / 240
export const MOST = 24
/** m/s: faster than this the hip has been put somewhere, and the sash goes with it as it hangs */
export const CARRY = 16
/** m: further than this in a frame it is another place, and the sash hangs anew */
export const ANEW = 1.5

/** How far below level a long tail settles in air that blows past at `speed` m/s, radians: its weight across itself is what
 *  the air pushes across it. */
export function settles(speed: number): number {
  const k = (CLOTH.across * speed * speed) / CLOTH.gravity
  // cos a = k sin² a
  return k < 1e-6 ? Math.PI / 2 : Math.acos((Math.sqrt(1 + 4 * k * k) - 1) / (2 * k))
}

export const LIE = {
  /** m a leg or the seat has pushed a tail, on the average, for it to lie quite flat on the robe there */
  flat: 0.03,
  /** m it then lies further out: the robe's own folds */
  over: 0.03,
  /** s in which it turns over */
  turn: 0.07,
} as const
