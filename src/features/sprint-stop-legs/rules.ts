// Every number of the knees in a sprint stop, and when they are looked at. Pure.

export const KNEE = {
  /** a knee, and the kneecap on it, point no further than this off straight ahead (cosine: 60 degrees) */
  ahead: 0.5,
  /** ... and turn about the line from hip to ankle at most this fast (rad/s) */
  turn: 14,
  /** a leg that is laid anew is folded this much before it is brought to its place (radians): enough for the solver to see
   *  which way it folds, and so little that it still reaches as far as before */
  fold: 0.25,
  /** a knee nearer than this to the line from hip to ankle points nowhere (m) */
  straight: 0.01,
  /** how long after the stop's own clip the knees are still looked at (s) */
  after: 0.4,
  /** slower than this nobody sprints, and there is no stop to come (m/s) */
  slow: 3,
} as const

/** Whether the legs only carry the body. A kick, a block, a dodge or a hit has them to itself, and its knees go where it
 *  was made to put them. */
export function onFoot(state: string): boolean {
  return state === 'stop' || state === 'idle' || state === 'loco' || state === 'start' || state === 'pivot'
}
