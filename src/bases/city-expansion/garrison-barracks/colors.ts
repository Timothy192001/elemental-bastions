// The squads' banners: painted from their design as numbers, for the cloth in the yard and the picture in the inspector
// alike. No canvas needed; tests paint in node.
import { clamp, type FactionId } from '../../core/index.ts'
import { DYES, type BannerDesign, type BannerEmblem } from './rules.ts'
import { lerp, makeNoise, mixRgb, rgb, sigil, smooth, type Noise, type Rgb } from './paint.ts'

/** A banner is twice as tall as it is wide. */
export const BANNER_ASPECT = 2

const E = 0.03
const box = (x: number, y: number, cx: number, cy: number, hx: number, hy: number): number => smooth(E, -E, Math.max(Math.abs(x - cx) - hx, Math.abs(y - cy) - hy))
const disc = (x: number, y: number, cx: number, cy: number, r: number): number => smooth(E, -E, Math.hypot(x - cx, y - cy) - r)
const turn = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)]
/** A leaf-shaped blade from `y0` up to `y1`, widest a third of the way. */
const leaf = (x: number, y: number, y0: number, y1: number, w: number): number => {
  const v = (y - y0) / (y1 - y0)
  if (v < 0 || v > 1) return 0
  return smooth(E, -E, Math.abs(x) - w * Math.min(v / 0.3, (1 - v) / 0.7) ** 0.8)
}

/** An emblem in a square from -1 to 1 (y up): 0 outside it, 1 inside. */
export function emblemAt(id: BannerEmblem, faction: FactionId, x: number, y: number): number {
  switch (id) {
    case 'sigil': return sigil(faction, x, y)
    case 'spear': {
      let s = 0
      for (const a of [-0.62, 0.62]) {
        const [u, v] = turn(x, y, a)
        s = Math.max(s, box(u, v, 0, -0.18, 0.045, 0.74), leaf(u, v, 0.5, 1.08, 0.17), box(u, v, 0, 0.46, 0.13, 0.035))
      }
      return s
    }
    case 'focus': {
      const d = Math.abs(x) / 0.34 + Math.abs(y - 0.14) / 0.62
      const facet = smooth(0.03, 0.055, Math.abs(Math.abs(x) - 0.13 * (1 - Math.abs(y - 0.14) / 0.62)))
      let s = smooth(1.05, 0.95, d) * (0.35 + 0.65 * facet)
      for (const side of [-1, 1]) {
        const r = Math.hypot(x, y - 0.14)
        s = Math.max(s, smooth(0.075, 0.035, Math.abs(r - 0.72)) * smooth(0.12, 0.2, side * x) * smooth(0.62, 0.52, y))
      }
      return Math.max(s, box(x, y, 0, -0.78, 0.055, 0.2), box(x, y, 0, -0.62, 0.2, 0.045))
    }
    case 'tower': {
      let s = Math.max(box(x, y, 0, -0.18, 0.4, 0.6), box(x, y, 0, 0.42, 0.54, 0.13), box(x, y, 0, -0.82, 0.58, 0.1))
      for (const c of [-0.42, 0, 0.42]) s = Math.max(s, box(x, y, c, 0.66, 0.12, 0.13))
      const gate = Math.max(box(x, y, 0, -0.55, 0.15, 0.24), disc(x, y, 0, -0.31, 0.15))
      return s * (1 - gate) * (1 - box(x, y, 0, 0.14, 0.05, 0.13))
    }
    case 'maul': {
      const [u, v] = turn(x, y, 0.5)
      const haft = box(u, v, 0, -0.2, 0.055, 0.78)
      const head = Math.max(box(u, v, 0, 0.56, 0.44, 0.2), box(u, v, 0.5, 0.56, 0.08, 0.26), box(u, v, -0.5, 0.56, 0.08, 0.26))
      return Math.max(haft, head)
    }
    case 'star': {
      const r = Math.hypot(x, y)
      const a = Math.atan2(x, y)
      const k = Math.abs(((((a / Math.PI) * 4) % 1) + 1) % 1 - 0.5) * 2
      const long = Math.round((a / Math.PI) * 4) % 2 === 0 ? 0.95 : 0.6
      return Math.max(smooth(E, -E, r - lerp(0.26, long, k ** 2.2)) * smooth(0.1, 0.14, r), disc(x, y, 0, 0, 0.09))
    }
    case 'moon': return Math.max(disc(x, y, 0, 0, 0.8) * (1 - disc(x, y, 0.3, 0.16, 0.66)), disc(x, y, 0.36, 0.2, 0.15))
    case 'feather': {
      const [u, v] = turn(x, y, -0.45)
      const bow = u - 0.1 * v * v
      const vane = leaf(bow, v, -0.62, 0.98, 0.32)
      const barb = smooth(0.32, 0.5, Math.abs((((v * 5.5 - Math.abs(bow) * 3.2) % 1) + 1) % 1 - 0.5) * 2)
      return Math.max(vane * (0.3 + 0.7 * barb) * smooth(0.02, 0.05, Math.abs(bow)), box(bow, v, 0, -0.08, 0.022, 0.86))
    }
  }
}

/** The second colour's share at a place; u to the right and v up, both 0..1. */
export function patternAt(d: BannerDesign, u: number, v: number): number {
  const soft = 0.006
  switch (d.pattern) {
    case 'plain': return Math.max(smooth(0.09 + soft, 0.09 - soft, Math.min(u, 1 - u)), smooth(0.952 - soft / 2, 0.952 + soft / 2, v))
    case 'halves': return smooth(0.5 - soft, 0.5 + soft, u)
    case 'band': return smooth(0.5 - soft, 0.5 + soft, 1 - Math.abs(v - 0.56) / 0.44)
    case 'chevron': return smooth(soft, -soft, Math.abs(v - 0.16 - Math.abs(u - 0.5) * 0.5) - 0.055)
    case 'quarters': return (smooth(0.5 - soft, 0.5 + soft, u) - 0.5) * (smooth(0.56 - soft / 2, 0.56 + soft / 2, v) - 0.5) * 2 + 0.5
    case 'stripes': return smooth(0.5 - soft, 0.5 + soft, Math.abs((((v * 5) % 1) + 1) % 1 - 0.5) * 2)
  }
}

/** Cloth there (1) or past the cut of its lower edge (0). */
export function clothAt(d: BannerDesign, u: number, v: number): number {
  const across = Math.abs(u - 0.5) * 2
  const hem = d.cut === 'straight' ? 0.012 : d.cut === 'swallow' ? 0.012 + 0.2 * (1 - across) : 0.012 + 0.17 * across
  return smooth(hem - 0.004, hem + 0.004, v)
}

export interface PaintedBanner { width: number; height: number; color: Uint8Array<ArrayBuffer>; normal: Uint8Array<ArrayBuffer> }

let weave: Noise | null = null
const toByte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)

/** The banner in full: rows from the bottom up, as a texture wants them. */
export function paintBanner(d: BannerDesign, faction: FactionId, width: number): PaintedBanner {
  const noise = (weave ??= makeNoise(4211))
  const height = width * BANNER_ASPECT
  const color = new Uint8Array(width * height * 4)
  const normal = new Uint8Array(width * height * 4)
  const relief = new Float32Array(width * height)
  const field = rgb(DYES[d.field].color)
  const second = rgb(DYES[d.second].color)
  const mark = rgb(DYES[d.mark].color)
  const mud: Rgb = [0.3, 0.25, 0.19]
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const i = y * width + x
      const sign = emblemAt(d.emblem, faction, (u - 0.5) * 2.7, (v - 0.56) * 5.4)
      const worn = noise(u, v, 5, 10, 4)
      const thread = noise(u, v, 130, 260)
      const twill = Math.sin((u * 150 + v * 300) * Math.PI) * 0.5 + 0.5
      // an outline round the mark, sewn down: it reads on either colour of the field
      const base = mixRgb(field, second, patternAt(d, u, v))
      const rim = sign > 0.02 && sign < 0.55 ? 0.35 : 0
      let c = mixRgb(base, mark, smooth(0.35, 0.6, sign))
      const hem = smooth(0.032, 0.024, Math.min(u, 1 - u)) + smooth(0.012, 0.008, 1 - v)
      const k = (0.74 + worn * 0.22 + thread * 0.12 + twill * 0.05) * (1 - rim) * (1 - 0.28 * clamp(hem, 0, 1))
      c = mixRgb(c, mud, smooth(0.2, 0, v) * worn * 0.55)
      color[i * 4] = toByte(c[0] * k)
      color[i * 4 + 1] = toByte(c[1] * k)
      color[i * 4 + 2] = toByte(c[2] * k)
      color[i * 4 + 3] = toByte(clothAt(d, u, v))
      relief[i] = twill * 0.25 + thread * 0.3 + smooth(0.3, 0.6, sign) * 0.5 + hem * 0.3
    }
  }
  const at = (x: number, y: number): number => relief[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * 0.55
    const ny = (at(x, y - 1) - at(x, y + 1)) * 0.55
    const l = 1 / Math.hypot(nx, ny, 1)
    normal.set([toByte(nx * l * 0.5 + 0.5), toByte(ny * l * 0.5 + 0.5), toByte(l * 0.5 + 0.5), 255], (y * width + x) * 4)
  }
  return { width, height, color, normal }
}
