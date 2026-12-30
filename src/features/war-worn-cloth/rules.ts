// Where the dust of Stone's blows and the water of Tide's lie on a fighter's clothes. Every number (pure).

/** Heights and widths are metres on the fighter as they were made: arms out to the sides, the ground at 0. */
export const WORN = {
  /** below the first everything counts as hem or boot, above the second nothing does */
  hem: [0.3, 0.95],
  /** the tops of shoulders and sleeves, and the hood */
  top: [1.38, 1.52],
  /** from here on it is a sleeve: what runs down a hanging arm runs along it */
  sleeve: [0.2, 0.3],
  /** a mark (`marks.ts`: at most 0.85, more for every hit) shows in full strength from this much on */
  shows: 0.16,
  /** how much of the noise is covered as the first of it shows */
  first: 0.22,
} as const

export const DUST = {
  /** what a full mark covers more: anywhere, at the hem, on the shoulders */
  body: 0.2,
  hem: 0.36,
  top: 0.16,
  /** patches a metre, coarse to fine, and the share of each */
  size: [13, 44, 170],
  share: [0.32, 0.36, 0.32],
  /** how gently a patch ends (noise) */
  soft: 0.28,
  /** the stone's own colour (linear), and how well it hides the cloth where it lies */
  color: [0.42, 0.36, 0.27],
  hides: 0.7,
  /** on dark cloth a thin layer is darker: at most so many times the cloth, and so much of its own */
  over: 4,
  own: 0.34,
  rough: 0.97,
} as const

export const DAMP = {
  body: 0.24,
  hem: 0.3,
  /** patches a metre across and along the way water runs, and of the finer ones */
  across: 13,
  along: 3.2,
  finer: 2.7,
  share: [0.64, 0.36],
  soft: 0.035,
  /** wet cloth is this dark, and shines this much (roughness, and how far towards it) */
  dark: 0.5,
  rough: 0.4,
  shine: 0.7,
} as const

const clamp = (v: number): number => Math.min(1, Math.max(0, v))
const step = ([a, b]: readonly [number, number], v: number): number => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Up to which value of the noise (0..1) a mark covers the cloth at height `y`: the same sum as in the shader. */
export function covers(kind: 'dust' | 'damp', mark: number, y: number): number {
  const low = 1 - step(WORN.hem, y)
  return WORN.first + mark * (kind === 'dust' ? DUST.body + DUST.hem * low + DUST.top * step(WORN.top, y) : DAMP.body + DAMP.hem * low)
}
