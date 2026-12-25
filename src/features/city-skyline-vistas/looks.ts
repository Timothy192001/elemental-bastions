// What stands on the horizon of each faction, as plain numbers. No Three, no page.
//
// Heights are slopes: the tangent of how high something stands over the horizon (0.1 is 5.7 degrees), for the vista is
// far enough away to look the same from everywhere. Angles are the game's: 0 looks along +z, a quarter turn along +x.
import type { FactionId } from '../../bases/core/types.ts'

export type RangeKind =
  /** low broken rock */
  | 'ridge'
  /** fire mountains with open craters */
  | 'cones'
  /** pointed peaks cut by inlets */
  | 'fjord'
  /** pressure ridges of sea ice */
  | 'ice'
  /** flat tables with sheer sides */
  | 'mesa'
  /** snow mountains */
  | 'alp'
  /** slopes cut into steps */
  | 'terrace'

export interface Range {
  kind: RangeKind
  seed: number
  /** lowest and highest crest */
  lo: number
  hi: number
  /** how many crests go round, roughly six for each */
  wave: number
  /** how much of the far air lies over its crest and over its foot, 0..1 */
  haze: [crest: number, foot: number]
  /** its rock low down and high up */
  foot: number
  crest: number
  /** what lies on it: snow, ash, scrub or grass */
  cover: number
}

/** A soft card of smoke, mist or cloud. */
export interface Veil {
  /** 0 a bank that lies along the horizon, 1 a plume that rises from a crater */
  plume: 0 | 1
  angle: number
  /** where it begins, over the horizon */
  low: number
  /** to each side, radians */
  half: number
  high: number
  /** 0..1 */
  thick: number
  /** radians a second */
  drift: number
}

export interface VistaLook {
  /** far to near: each is painted over the one before */
  ranges: readonly [Range, Range, Range]
  /** what the smoke or cloud is stained with: 1, 1, 1 is the sky's own cloud */
  stain: readonly [number, number, number]
  /** banks of mist or cloud: how many, how high they may begin, their size and how thick */
  banks: { count: number; low: [number, number]; half: [number, number]; high: [number, number]; thick: [number, number]; drift: number }
}

/** The fire mountains: where, how high, how wide (radians to where the slope has run out), and how thickly each smokes. */
export const CONES: readonly { angle: number; high: number; wide: number; smoke: number }[] = [
  { angle: 0.12, high: 0.3, wide: 0.52, smoke: 0.8 },
  { angle: 1.25, high: 0.22, wide: 0.36, smoke: 0 },
  { angle: 3.05, high: 0.36, wide: 0.62, smoke: 1 },
  { angle: 4.2, high: 0.25, wide: 0.42, smoke: 0.55 },
  { angle: 5.3, high: 0.29, wide: 0.46, smoke: 0.7 },
]
/** Where the sea comes in between Tide's mountains, and half the width of the water. */
export const INLETS: readonly { angle: number; half: number }[] = [
  { angle: 0.35, half: 0.1 }, { angle: 1.5, half: 0.06 }, { angle: 2.75, half: 0.12 }, { angle: 4.55, half: 0.07 }, { angle: 5.6, half: 0.09 },
]
/** Stone's ruined watchtowers: which range they stand on, where, how high, and which side of the top has fallen. */
export const TOWERS: readonly { range: 1 | 2; angle: number; high: number; fallen: -1 | 1 }[] = [
  { range: 1, angle: 0.28, high: 0.062, fallen: 1 },
  { range: 2, angle: 0.95, high: 0.05, fallen: -1 },
  { range: 1, angle: 1.55, high: 0.055, fallen: -1 },
  { range: 2, angle: 2.75, high: 0.058, fallen: 1 },
  { range: 1, angle: 3.3, high: 0.07, fallen: -1 },
  { range: 1, angle: 3.42, high: 0.036, fallen: 1 },
  { range: 2, angle: 4.35, high: 0.052, fallen: 1 },
  { range: 1, angle: 5.2, high: 0.06, fallen: 1 },
  { range: 2, angle: 5.95, high: 0.046, fallen: -1 },
]

export const VISTAS: Readonly<Record<FactionId, VistaLook>> = {
  flame: {
    ranges: [
      { kind: 'ridge', seed: 3.1, lo: 0.09, hi: 0.19, wave: 3.4, haze: [0.7, 0.9], foot: 0x5a4a4c, crest: 0x6d5a58, cover: 0x857470 },
      { kind: 'cones', seed: 7.7, lo: 0.05, hi: 0.13, wave: 4.2, haze: [0.24, 0.74], foot: 0x33282d, crest: 0x3b2c2e, cover: 0x65524f },
      { kind: 'ridge', seed: 12.4, lo: 0.035, hi: 0.095, wave: 7, haze: [0.22, 0.62], foot: 0x2c2529, crest: 0x352b2d, cover: 0x57494a },
    ],
    stain: [0.5, 0.42, 0.42],
    banks: { count: 9, low: [0, 0.02], half: [0.3, 0.6], high: [0.05, 0.09], thick: [0.3, 0.5], drift: 0.0012 },
  },
  tide: {
    ranges: [
      { kind: 'alp', seed: 5.2, lo: 0.13, hi: 0.29, wave: 4.4, haze: [0.62, 0.86], foot: 0x54687c, crest: 0x6f8496, cover: 0xe6f1fa },
      { kind: 'fjord', seed: 9.6, lo: 0.13, hi: 0.36, wave: 3.6, haze: [0.32, 0.72], foot: 0x2b3e50, crest: 0x435a6e, cover: 0xd3e4f0 },
      { kind: 'ice', seed: 2.3, lo: 0.012, hi: 0.075, wave: 22, haze: [0.16, 0.5], foot: 0x7fb4cf, crest: 0xcfeaf6, cover: 0xf4fcff },
    ],
    stain: [1, 1, 1],
    banks: { count: 11, low: [0.015, 0.06], half: [0.25, 0.55], high: [0.03, 0.07], thick: [0.35, 0.6], drift: 0.0016 },
  },
  stone: {
    ranges: [
      { kind: 'mesa', seed: 4.4, lo: 0.12, hi: 0.25, wave: 1.7, haze: [0.6, 0.84], foot: 0x9b6f55, crest: 0xb58763, cover: 0xa79a72 },
      { kind: 'mesa', seed: 8.9, lo: 0.09, hi: 0.27, wave: 2.4, haze: [0.34, 0.72], foot: 0x8b5a40, crest: 0xb07a52, cover: 0x8f8a5c },
      { kind: 'mesa', seed: 1.8, lo: 0.03, hi: 0.13, wave: 3.4, haze: [0.18, 0.56], foot: 0x7c4c34, crest: 0xa26a45, cover: 0x7d7a4c },
    ],
    stain: [1, 0.86, 0.7],
    banks: { count: 9, low: [0, 0.03], half: [0.3, 0.7], high: [0.04, 0.08], thick: [0.25, 0.42], drift: 0.0009 },
  },
  gale: {
    ranges: [
      { kind: 'alp', seed: 6.6, lo: 0.17, hi: 0.4, wave: 2.9, haze: [0.32, 0.78], foot: 0x5d7086, crest: 0x8797a6, cover: 0xfbfbf8 },
      { kind: 'terrace', seed: 11.3, lo: 0.08, hi: 0.23, wave: 3.2, haze: [0.2, 0.62], foot: 0x4c6250, crest: 0x86907a, cover: 0x8da468 },
      { kind: 'terrace', seed: 15.9, lo: 0.03, hi: 0.11, wave: 5, haze: [0.1, 0.52], foot: 0x3b503f, crest: 0x75826a, cover: 0x7f9a5a },
    ],
    stain: [1.05, 1.03, 1],
    banks: { count: 20, low: [0.0, 0.15], half: [0.18, 0.5], high: [0.05, 0.12], thick: [0.55, 0.95], drift: 0.0032 },
  },
}

/** How clear the air before the mountains is, 1 as they are painted. An arena's own hills already fade into its fog: what
 *  stands behind them has to be fainter yet, or it seems to stand in front. */
export const CLEAR = { city: 1, arena: 0.62 } as const

/** The crests give way where the faction's own sun stands low, so that it hangs in a saddle: how wide, and how much of them stays. */
export const SADDLE = { half: 0.3, keep: 0.42 }
