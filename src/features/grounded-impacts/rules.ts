// Every number of the ground a heavy skill breaks. Pure: no DOM, no three.js.
import type { FactionId } from '../../bases/core/types.ts'

type RGB = readonly [number, number, number]

export interface Broken {
  /** what is thrown up behind the front: ash, spray, soil, dust (albedo, linear) */
  dust: RGB
  /** the ground that lies open where it ran */
  soil: RGB
  /** the element's own light, only in the front's thin edge and its marks (linear, at full daylight) */
  light: RGB
  /** the pieces: their stone, and what glows in their cracks */
  rock: RGB
  seam: RGB
}

export const BROKEN: Readonly<Record<FactionId, Broken>> = {
  flame: { dust: [0.17, 0.135, 0.12], soil: [0.035, 0.026, 0.022], light: [1.7, 0.42, 0.05], rock: [0.1, 0.078, 0.07], seam: [1.9, 0.55, 0.07] },
  tide: { dust: [0.62, 0.74, 0.8], soil: [0.075, 0.09, 0.095], light: [0.16, 0.62, 1.05], rock: [0.42, 0.62, 0.74], seam: [0.3, 0.8, 1.1] },
  stone: { dust: [0.36, 0.3, 0.215], soil: [0.1, 0.072, 0.046], light: [0.42, 0.66, 0.14], rock: [0.3, 0.262, 0.205], seam: [0.55, 0.8, 0.2] },
  gale: { dust: [0.56, 0.53, 0.46], soil: [0.155, 0.13, 0.095], light: [0.62, 0.92, 0.95], rock: [0.46, 0.435, 0.38], seam: [0.6, 0.85, 0.85] },
}

export const GROUND = {
  /** how much of the ground the dust, the open soil and the light may cover where each is thickest */
  dust: 0.62,
  soil: 0.5,
  light: 0.8,
  /** light on flat ground (W, linear luminance over pi) at which the element's light is at its full strength: a clear noon.
   *  Less light on the ground, less of it: at dusk the same ring used to burn like a lamp. */
  noon: 1.2,
  /** never less than this share of it, or it would be lost at night */
  least: 0.3,
  /** a piece nearer to the lens than the first is not drawn, from the second on it has its whole size (m) */
  lens: [1.1, 3],
} as const

/** The share of the element's light, `w`: the light on flat ground. (The same sum stands in the shaders.) */
export const glowShare = (w: number): number => Math.min(1, Math.max(GROUND.least, Math.sqrt(Math.max(0, w) / GROUND.noon)))
