// Pure: every number of the signs (metres, seconds).
export const SIGN = {
  /** The line that counts: half its width, and how much it shines by itself (night, shade). */
  line: 0.038,
  shine: 0.34,
  /** A road's cross lines, as a share of its sides. */
  seam: 0.22,
  /** The ground has given way this far past the edge as the blow lands: none of it is left whole. */
  past: 0.7,
  /** How fast what glows in the cracks goes out after the blow (a second). */
  cool: 1.6,
  /** A warning that is broken off goes out in this long: `GROUND_FX.cancel`. */
  cancel: 0.3,
  /** Reduce motion: what moves by itself goes at this share of its speed. What tells the time does not change. */
  calm: 0.2,
} as const
