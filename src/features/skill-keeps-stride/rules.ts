// Whether the legs run on under a skill (pure). README.md has the why.

export const STRIDE = {
  /** a skill that gives the walk less of the legs than this plants the feet (0..1) */
  legs: 0.05,
  /** as fast as this (m/s) when it begins, or it is a skill from a stand */
  run: 1.2,
  /** slower than this (m/s) the body is coming to a stand: from here on it is a stop, as in any walk */
  stand: 0.6,
  /** faster than this (m/s) it is the skill's own rush that carries it */
  rush: 16,
  /** the cosine between the way they go and the way they face: to run into it, and to run on
   *  (to the side and backwards a fighter steps out of the stance: that is not a run) */
  ahead: [0.85, 0.7],
  /** higher over the ground than this (m) there is nothing to run on */
  off: 0.08,
}

/**
 * The game tells a body that the stick is let go of for as long as a skill has the feet, though the skill leaves it its walk. This
 * says when that is not so: they run on ahead under it. Only who ran into it does, and only until they first do not. `began`: this
 * is its first tick; `on`: they ran on at the last one; `legs`: how much of the legs the skill gives the walk now, `was`: at the
 * last tick (falling: it takes them back, for a rush or to plant them); `vx`, `vz`: the way they go (m/s, to their left and
 * ahead); `high`: m over the ground.
 */
export function runsOn(began: boolean, on: boolean, legs: number, was: number, vx: number, vz: number, grounded: boolean, high: number): boolean {
  if (!(began || (on && legs >= was - 1e-6)) || !grounded || high >= STRIDE.off || legs <= STRIDE.legs) return false
  const speed = Math.sqrt(vx * vx + vz * vz)
  return speed > (began ? STRIDE.run : STRIDE.stand) && speed < STRIDE.rush && vz > speed * STRIDE.ahead[began ? 0 : 1]
}
