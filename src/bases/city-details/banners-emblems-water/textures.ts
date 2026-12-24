// Every picture the landmarks wear, worked out in code from the theme: no files, no canvas, so it also runs in node.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { DistanceField, emblemShapes, glyphStrokes } from './emblems.ts'
import { themeRng, type Theme } from './theme.ts'

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Smooth noise in 0..1 that repeats every `cells` along both sides of a 0..1 square. */
function tileNoise(seed: number, cells: number): (u: number, v: number) => number {
  const rng = makeRng(seed)
  const g = Float32Array.from({ length: cells * cells }, () => rng())
  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const i = Math.floor(x)
    const j = Math.floor(y)
    let fx = x - i
    let fy = y - j
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    const a = ((i % cells) + cells) % cells
    const b = ((j % cells) + cells) % cells
    const a1 = (a + 1) % cells
    const b1 = (b + 1) % cells
    return mix(mix(g[b * cells + a], g[b * cells + a1], fx), mix(g[b1 * cells + a], g[b1 * cells + a1], fx), fy)
  }
}

function texture(data: Uint8Array<ArrayBuffer>, w: number, h: number, srgb: boolean, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/**
 * The stone's close-up look, tiling: slope in r and g, tone in b, roughness in a. Chisel strokes for Stone, gas pits and
 * cracks for Flame's basalt, fine beds for Gale's limestone, veins for Tide's marble.
 */
export function stoneTexture(theme: Theme, size: number): THREE.DataTexture {
  const seed = Math.floor(themeRng(theme, 'stone-map')() * 1e9)
  const n = [4, 8, 16, 32, 64].map((c, i) => tileNoise(seed + i * 101, c))
  const height = new Float32Array(size * size)
  const tone = new Float32Array(size * size)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size
      const v = j / size
      const a = n[0](u, v)
      const b = n[1](u, v)
      const c = n[2](u, v)
      const d = n[3](u, v)
      const e = n[4](u, v)
      const body = a * 0.4 + b * 0.3 + c * 0.18 + d * 0.12
      let h = body * 0.5 + d * 0.1 + e * 0.06
      let k = 0.62 + (body - 0.5) * 0.7 + (e - 0.5) * 0.14
      if (theme.faction === 'stone') {
        const w = Math.abs(((u * 10 + v * 6 + a * 1.4) % 1) - 0.5) * 2
        const cut = step(0.55, 0.95, w) * step(0.35, 0.6, b)
        h -= cut * 0.14
        k -= cut * 0.1
      } else if (theme.faction === 'flame') {
        const pit = step(0.7, 0.86, e) * step(0.4, 0.65, c)
        const crack = 1 - step(0, 0.045, Math.abs(b - 0.5 + (d - 0.5) * 0.3))
        h -= pit * 0.24 + crack * 0.16
        k -= pit * 0.24 + crack * 0.2
      } else if (theme.faction === 'gale') {
        const bed = Math.sin((v * 9 + a * 0.8) * Math.PI * 2)
        h = h * 0.6 + bed * 0.035
        k = 0.66 + (body - 0.5) * 0.4 + bed * 0.045
      } else {
        const vein = 1 - step(0, 0.05, Math.abs(a * 0.6 + b * 0.3 + c * 0.1 - 0.5))
        h = h * 0.45 - vein * 0.03
        k = 0.7 + (body - 0.5) * 0.35 - vein * 0.22
      }
      height[j * size + i] = h
      tone[j * size + i] = k
    }
  }
  const data = new Uint8Array(size * size * 4)
  const strength = size / 40
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const p = j * size + i
      const dx = height[j * size + ((i + 1) % size)] - height[j * size + ((i + size - 1) % size)]
      const dy = height[((j + 1) % size) * size + i] - height[((j + size - 1) % size) * size + i]
      data[p * 4] = 255 * clamp01(0.5 - dx * strength)
      data[p * 4 + 1] = 255 * clamp01(0.5 - dy * strength)
      data[p * 4 + 2] = 255 * clamp01(tone[p])
      data[p * 4 + 3] = 255 * clamp01(0.95 - tone[p] * 0.25)
    }
  }
  return texture(data, size, size, false, true)
}

/** Tiling noise for whatever flows: slope in r and g, a soft field in b, downward streaks in a. */
export function flowTexture(theme: Theme, size: number): THREE.DataTexture {
  const seed = Math.floor(themeRng(theme, 'flow-map')() * 1e9)
  const n = [5, 11, 23].map((c, i) => tileNoise(seed + i * 77, c))
  const across = tileNoise(seed + 900, 31)
  const f = (u: number, v: number): number => n[0](u, v) * 0.5 + n[1](u, v) * 0.32 + n[2](u, v) * 0.18
  const data = new Uint8Array(size * size * 4)
  const e = 1 / size
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size
      const v = j / size
      const p = (j * size + i) * 4
      data[p] = 255 * clamp01(0.5 - (f(u + e, v) - f(u - e, v)) * size * 0.05)
      data[p + 1] = 255 * clamp01(0.5 - (f(u, v + e) - f(u, v - e)) * size * 0.05)
      data[p + 2] = 255 * f(u, v)
      data[p + 3] = 255 * clamp01(step(0.3, 0.85, across(u, 0.1 + 0.06 * Math.sin(v * Math.PI * 2)) * 0.65 + n[1](u, v) * 0.45))
    }
  }
  return texture(data, size, size, false, true)
}

export interface ClothMaps {
  map: THREE.DataTexture
  /** Slope in r and g, roughness in b, thread shine in a. */
  relief: THREE.DataTexture
}

export type ClothKind = 'war' | 'pennant' | 'bunting'

/** Width over height of the cloth each picture is for. A bunting's picture holds two flags side by side. */
export const CLOTH_ASPECT: Readonly<Record<ClothKind, number>> = { war: 1.5 / 3.1, pennant: 0.72 / 3.4, bunting: 0.46 / 0.62 }

/** Woven and embroidered cloth: weave, hems, bands, the emblem in raised thread, sun and rain. */
export function clothTexture(theme: Theme, kind: ClothKind, height: number): ClothMaps {
  const w = kind === 'war' ? height / 2 : kind === 'pennant' ? height / 4 : height
  const h = height
  const cells = kind === 'bunting' ? 2 : 1
  const aspect = CLOTH_ASPECT[kind]
  const rng = themeRng(theme, `cloth-${kind}`)
  const pattern = Math.floor(rng() * 3)
  const field = new DistanceField(emblemShapes(theme.faction))
  const seed = Math.floor(rng() * 1e9)
  const soft = tileNoise(seed, 6)
  const fine = tileNoise(seed + 5, 40)
  const glyphs = Array.from({ length: 5 }, () => glyphStrokes(theme.faction, rng))
  const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
  const base = rgb(theme.palette.field)
  const band = rgb(theme.palette.band)
  const thread = rgb(theme.palette.thread)

  /** Distance to a glyph's nearest stroke, in cells. */
  const glyphAt = (strokes: (typeof glyphs)[number], x: number, y: number): number => {
    let best = 9
    for (const [a, b] of strokes) {
      const ex = b[0] - a[0]
      const ey = b[1] - a[1]
      const t = clamp01(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey))
      best = Math.min(best, Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t))
    }
    return best
  }

  const data = new Uint8Array(w * h * 4)
  const lift = new Float32Array(w * h)
  const shine = new Float32Array(w * h)
  const px = 1 / h
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const cell = Math.floor((i / w) * cells)
      const u = (i / w) * cells - cell
      const v = j / h
      // Metres of cloth, one unit being its height.
      const x = (u - 0.5) * aspect
      const y = v
      const side = aspect / 2 - Math.abs(x)
      let bands = 0
      let gold = 0
      if (kind === 'war') {
        const ex = x / 0.2
        const ey = (y - 0.6) / 0.2
        const d = field.at(ex, ey) * 0.2
        gold = 1 - step(-px, px, d)
        bands = Math.max(bands, 1 - step(0.032, 0.034, side))
        gold = Math.max(gold, step(0.036, 0.038, side) * (1 - step(0.043, 0.045, side)))
        const chevron = y - 0.26 + (pattern === 2 ? -1 : 1) * Math.abs(x) * (pattern === 1 ? 0 : 0.5)
        if (side > 0.045) {
          bands = Math.max(bands, step(0, 0.003, chevron) * (1 - step(0.075, 0.078, chevron)))
          gold = Math.max(gold, step(0.088, 0.09, chevron) * (1 - step(0.095, 0.097, chevron)), step(-0.02, -0.018, chevron) * (1 - step(-0.013, -0.011, chevron)))
          const g = Math.floor((x / aspect + 0.5) * 5)
          const gx = ((x / aspect + 0.5) * 5 - g - 0.5) * (aspect / 5)
          gold = Math.max(gold, 1 - step(0.0035, 0.0055, glyphAt(glyphs[Math.min(4, Math.max(0, g))], gx / 0.05, (chevron - 0.038) / 0.05) * 0.05))
        }
        bands = Math.max(bands, step(0.93, 0.933, y))
      } else if (kind === 'pennant') {
        const d = field.at(x / 0.076, (y - 0.85) / 0.076) * 0.076
        gold = 1 - step(-px, px, d)
        bands = Math.max(1 - step(0.017, 0.019, side), step(0.955, 0.958, y))
        for (let k = 0; k < 3; k++) {
          const at = 0.1 + k * 0.045
          bands = Math.max(bands, step(at, at + 0.003, y) * (1 - step(at + 0.024, at + 0.027, y)))
        }
        for (let k = 0; k < 5; k++) {
          const gy = (y - (0.69 - k * 0.095)) / 0.078
          if (Math.abs(gy) < 0.6) gold = Math.max(gold, 1 - step(0.0035, 0.0055, glyphAt(glyphs[k], x / 0.078, gy) * 0.078))
        }
        gold = Math.max(gold, step(0.76, 0.762, y) * (1 - step(0.765, 0.767, y)))
      } else {
        const d = field.at(x / 0.21, (y - 0.64) / 0.21) * 0.21
        gold = 1 - step(-px, px, d)
        // The point's two hems.
        const slope = aspect / 2 - Math.abs(x) - Math.max(0, 0.34 - y) * (aspect / 2 / 0.34)
        bands = Math.max(1 - step(0.028, 0.034, slope), step(0.94, 0.945, y))
      }
      const swap = cell === 1
      const ground = swap ? band : base
      const edge = swap ? thread : band
      const s = soft(u + cell * 0.37, v)
      const wear = 0.86 + s * 0.2 + (fine(u, v) - 0.5) * 0.08
      const damp = 1 - 0.28 * step(0.16, 0, y) * (0.5 + s)
      const weave = ((i & 1) ^ (j & 1) ? 1 : 0.94)
      const stitch = gold > 0.5 ? 0.88 + 0.16 * (((i + j * 2) % 5) / 4) : 1
      const p = (j * w + i) * 4
      for (let c = 0; c < 3; c++) {
        const cloth = mix(ground[c], edge[c], bands)
        data[p + c] = Math.min(255, mix(cloth * weave, thread[c] * stitch, swap ? Math.max(0, gold - bands) : gold) * wear * damp)
      }
      data[p + 3] = 255
      lift[j * w + i] = gold * 0.8 + bands * 0.35 + ((i & 1) ^ (j & 1)) * 0.1 + (gold > 0.5 ? ((i + j * 2) % 5) * 0.05 : 0)
      shine[j * w + i] = gold
    }
  }
  const relief = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const p = j * w + i
      const dx = lift[j * w + Math.min(w - 1, i + 1)] - lift[j * w + Math.max(0, i - 1)]
      const dy = lift[Math.min(h - 1, j + 1) * w + i] - lift[Math.max(0, j - 1) * w + i]
      relief[p * 4] = 255 * clamp01(0.5 - dx * 0.35)
      relief[p * 4 + 1] = 255 * clamp01(0.5 - dy * 0.35)
      relief[p * 4 + 2] = 255 * (0.92 - shine[p] * 0.42)
      relief[p * 4 + 3] = 255 * shine[p]
    }
  }
  return { map: texture(data, w, h, true, false), relief: texture(relief, w, h, false, false) }
}
