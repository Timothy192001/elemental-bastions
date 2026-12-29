// The cloth's own picture: dyed threads, a trim down both edges with a row of stitches, and a woven band over the hem, each
// element's in its own pattern. Pure: bytes, made once an element.
import type { ElementId } from '../../game/elements.ts'
import { DYES } from './rules.ts'

export const WIDE = 64
export const LONG = 256

/** Is this place of the hem's band thread? `x` runs 0..1 across the sash, `y` 0..1 over the band. */
export function pattern(el: ElementId, x: number, y: number): boolean {
  const f = (v: number): number => v - Math.floor(v)
  if (y < 0.09 || y > 0.91) return true
  const u = f(x * 4)
  switch (el) {
    // tongues, tides, steps, streams of air
    case 'fire': return Math.abs(y - (0.2 + 0.62 * (1 - Math.abs(u * 2 - 1)) ** 1.6)) < 0.1
    case 'water': return Math.abs(f(y * 2.6) - (0.5 + 0.26 * Math.sin(x * Math.PI * 6))) < 0.16
    case 'earth': return Math.abs(y - (0.26 + 0.24 * Math.min(2, Math.floor((1 - Math.abs(u * 2 - 1)) * 3)))) < 0.09
    default: return Math.abs(y - 0.5 - 0.3 * Math.sin(x * Math.PI * 4 + y * 2.4)) < 0.08 || Math.abs(y - 0.5 + 0.3 * Math.sin(x * Math.PI * 4 + y * 2.4)) < 0.05
  }
}

/** RGBA, sRGB: the knot is the first row. */
export function sashPicture(el: ElementId): Uint8Array<ArrayBuffer> {
  const { cloth, trim, thread } = DYES[el]
  const data = new Uint8Array(WIDE * LONG * 4)
  for (let y = 0; y < LONG; y++) for (let x = 0; x < WIDE; x++) {
    const u = (x + 0.5) / WIDE, v = (y + 0.5) / LONG
    const edge = Math.min(u, 1 - u)
    let dye = cloth
    if (edge < 0.1 || v > 0.965) dye = trim
    if (Math.abs(edge - 0.125) < 0.016 && y % 6 < 4) dye = thread
    if (v > 0.8 && v < 0.93 && edge > 0.14) dye = pattern(el, u, (v - 0.8) / 0.13) ? thread : trim
    // threads take the dye unevenly: along the cloth, across it, and in slow clouds
    const h = Math.sin(x * 127.1) * 43758.5, g = Math.sin(y * 311.7) * 24634.6
    const uneven = 0.93 + 0.07 * (h - Math.floor(h)) + 0.06 * (g - Math.floor(g)) + 0.05 * Math.sin(u * 5 + v * 17)
    const i = (y * WIDE + x) * 4
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, ((dye >> (16 - 8 * c)) & 255) * uneven)
    data[i + 3] = 255
  }
  return data
}
