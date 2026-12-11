// Colour grade per time of day, with an optional per-map override and lookup table (look plan Step 11).
// Pure, no Three.js: post.ts feeds these numbers to its one grade pass as uniforms, so changing the time of
// day or the map never rebuilds a shader. Low draws no grade at all (unchanged).

import type { TimeOfDay } from './sky.ts'

export type RGB = [number, number, number]

export interface Grade {
  saturation: number
  contrast: number
  /** overall colour multiplier */
  tint: RGB
  /** split tone: dark parts lean to `shadow`, bright parts to `high` */
  shadow: RGB
  high: RGB
  vignette: number
  /** 0..1: how much of the map's lookup table to mix in (0 = none) */
  lut: number
}

/** Golden hour: warm highlights, teal-leaning shadows, not brown. Dawn: pink-gold and blue. Dusk: cool, so the lanterns stand out warm. */
export const GRADES: Record<TimeOfDay, Grade> = {
  gold: {
    saturation: 1.1,
    contrast: 1.06,
    tint: [1.03, 1.0, 0.96],
    shadow: [0.93, 1.0, 1.05],
    high: [1.05, 1.0, 0.92],
    vignette: 0.32,
    lut: 0,
  },
  dawn: {
    saturation: 1.06,
    contrast: 1.04,
    tint: [1.03, 0.99, 1.0],
    shadow: [0.94, 0.97, 1.08],
    high: [1.06, 0.98, 0.95],
    vignette: 0.3,
    lut: 0,
  },
  dusk: {
    saturation: 1.0,
    contrast: 1.08,
    tint: [0.98, 0.99, 1.03],
    shadow: [0.92, 0.97, 1.1],
    high: [1.07, 0.99, 0.9],
    vignette: 0.36,
    lut: 0,
  },
}

/** What rain does to any grade: duller colour, flatter split tone. */
export const RAIN_GRADE = { saturation: 0.85, split: 0.5 }

/** A map can change a few numbers of any time of day (MapDef `look`, Step 83). */
export type GradeOverride = Partial<Grade>

export function gradeFor(tod: TimeOfDay, rain = false, map?: GradeOverride): Grade {
  const g: Grade = { ...GRADES[tod], ...(map ?? {}) }
  if (!rain) return g
  const flat = (c: RGB): RGB => c.map((v) => 1 + (v - 1) * RAIN_GRADE.split) as RGB
  return { ...g, saturation: g.saturation * RAIN_GRADE.saturation, shadow: flat(g.shadow), high: flat(g.high) }
}

/** Every grade keeps colour in a sane range: no channel pushed or cut by more than this. */
export const GRADE_LIMIT = 0.15

/**
 * A size³ lookup table as RGBA bytes (red fastest, then green, then blue), each cell the colour `fn` gives
 * for that cell's input colour (0..1). With no `fn` it is the identity (output = input).
 */
export function makeLut(size: number, fn?: (r: number, g: number, b: number) => RGB): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * size * 4)
  let i = 0
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const ir = r / (size - 1)
        const ig = g / (size - 1)
        const ib = b / (size - 1)
        const c = fn ? fn(ir, ig, ib) : ([ir, ig, ib] as RGB)
        out[i++] = Math.round(Math.min(1, Math.max(0, c[0])) * 255)
        out[i++] = Math.round(Math.min(1, Math.max(0, c[1])) * 255)
        out[i++] = Math.round(Math.min(1, Math.max(0, c[2])) * 255)
        out[i++] = 255
      }
    }
  }
  return out
}

/** Where an input colour lands in the table (the half-texel inset the shader uses), for tests. */
export function lutCoord(v: number, size: number): number {
  return (v * (size - 1) + 0.5) / size
}

export const LUT_SIZE = 16
