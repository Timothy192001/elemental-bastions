// The three quality tiers and how far things reach in each. Pure.

export type CityTier = 'high' | 'medium' | 'mobile'

/** Best first. */
export const CITY_TIERS: readonly CityTier[] = ['high', 'medium', 'mobile']

/** Metres from the camera, measured to a thing's near side. */
export interface LodRanges {
  /** drawn in full */
  detail: number
  /** crates, pots, signs and other street clutter is there */
  micro: number
  /** stalls, torches, banners */
  prop: number
  /** casts a shadow (0: nothing does) */
  shadow: number
  /** moves: cloth, wheels, wildlife */
  motion: number
}

export const LOD_RANGES: Readonly<Record<CityTier, Readonly<LodRanges>>> = {
  high: { detail: 24, micro: 65, prop: 130, shadow: 48, motion: 60 },
  medium: { detail: 16, micro: 42, prop: 95, shadow: 28, motion: 38 },
  mobile: { detail: 11, micro: 26, prop: 65, shadow: 0, motion: 22 },
}

export const LOD = {
  /** the last share of a range over which a thing shrinks into the ground instead of popping */
  fade: 0.2,
  /** sizes on the way, so a slow walk does not send every matrix again */
  sizes: 24,
  /** a level or shadow changes back this much nearer (m), so nothing flickers at the edge */
  slack: 1.5,
  /** the camera moves this far before distances are measured again (m) ... */
  step: 0.6,
  /** ... or turns this far (cosine of 2 degrees) */
  turn: 0.9994,
  /** seconds for the ranges to go most of the way to another tier's: the change runs over the streets as a ring */
  ease: 0.5,
} as const

/** How much of a thing is there at distance `d` from the camera: 1, less near the end of its range, 0 past it. */
export function presence(d: number, range: number): number {
  if (range <= 0 || d >= range) return 0
  if (range === Infinity) return 1
  const t = Math.min(1, (range - d) / (range * LOD.fade))
  return Math.ceil(t * t * (3 - 2 * t) * LOD.sizes) / LOD.sizes
}

/** Moves `now` toward the tier's ranges. True while anything moved. */
export function easeRanges(now: LodRanges, tier: CityTier, dt: number): boolean {
  const want = LOD_RANGES[tier]
  const k = 1 - Math.exp(-Math.max(0, dt) / LOD.ease)
  let moved = false
  for (const key in want) {
    const r = key as keyof LodRanges
    const gap = want[r] - now[r]
    if (gap === 0) continue
    now[r] = Math.abs(gap) < 0.25 ? want[r] : now[r] + gap * k
    moved = true
  }
  return moved
}
