// How each faction's ground wears (pure): the numbers behind the shader in floor.ts and the pictures in paint.ts.
import type { FactionId } from '../../bases/core/index.ts'

export interface GroundLook {
  /** packed earth, sRGB */
  soil: number
  /** share of the open yard that lies under it, 0..1 */
  cover: number
  /** what a crack does to the stone's own colour (linear, per channel): below 1 is a dark gap, above it frost or dust */
  crack: readonly [number, number, number]
  /** how much of the paving is cracked, 0..1, and how wide the cracks are, metres */
  broken: number
  width: number
  /** a broad stain over old paving, as a factor, and how strong it is */
  stain: readonly [number, number, number]
  stained: number
  /** how far the stone's brightness swings from patch to patch */
  swing: number
  /** gravel in the earth, and how far it has dried into plates: 0..1 */
  gravel: number
  dried: number
  /** roughness of the earth */
  rough: number
  /** colour of the shade where something stands on the ground, as a factor at its darkest */
  shade: readonly [number, number, number]
}

export const LOOKS: Readonly<Record<FactionId, GroundLook>> = {
  // cinders trodden flat, slabs split by the heat below
  flame: {
    soil: 0x64504a, cover: 0.46, crack: [0.2, 0.15, 0.14], broken: 0.62, width: 0.022,
    stain: [0.66, 0.6, 0.6], stained: 0.6, swing: 0.36, gravel: 0.55, dried: 0.5, rough: 0.94, shade: [0.34, 0.27, 0.27],
  },
  // frozen silt; frost has filled the cracks
  tide: {
    soil: 0x7d9cae, cover: 0.4, crack: [1.5, 1.42, 1.32], broken: 0.45, width: 0.015,
    stain: [0.62, 0.76, 0.84], stained: 0.6, swing: 0.3, gravel: 0.25, dried: 0.2, rough: 0.8, shade: [0.3, 0.38, 0.46],
  },
  // dry clay over broad old slabs
  stone: {
    soil: 0xb98458, cover: 0.55, crack: [0.3, 0.24, 0.2], broken: 0.55, width: 0.024,
    stain: [0.74, 0.7, 0.62], stained: 0.5, swing: 0.34, gravel: 0.65, dried: 0.85, rough: 0.97, shade: [0.36, 0.29, 0.25],
  },
  // pale wind-blown dust, hairline cracks, a little lichen
  gale: {
    soil: 0xc6b48f, cover: 0.42, crack: [0.4, 0.38, 0.33], broken: 0.38, width: 0.014,
    stain: [0.76, 0.84, 0.66], stained: 0.55, swing: 0.26, gravel: 0.4, dried: 0.35, rough: 0.95, shade: [0.4, 0.38, 0.36],
  },
}

export const DETAIL = {
  /** metres one repeat of the detail covers */
  tile: 4.6,
  /** the same picture's tone, this much larger and turned, says where the ground is worn: so no patch comes round again */
  broad: 0.118,
  /** texels across, by quality */
  size: { low: 256, medium: 512, high: 512 },
} as const
