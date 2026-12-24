// Painting without files or a canvas (it runs in node too): noise that tiles, and the signs that go on cloth. The same
// seed always paints the same.
import { clamp, makeRng, type FactionId } from '../../core/index.ts'

export type Rgb = readonly [number, number, number]
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const fract = (v: number): number => v - Math.floor(v)

/** Noise that repeats every `cells` cells over 0..1 (0..1 out). */
export type Noise = (u: number, v: number, cellsU: number, cellsV: number, octaves?: number) => number
export function makeNoise(seed: number): Noise {
  const rng = makeRng(seed)
  const grid = Float32Array.from({ length: 4096 }, () => rng())
  const at = (x: number, y: number, k: number): number => grid[(Math.imul(x, 73) ^ Math.imul(y, 179) ^ Math.imul(k, 947)) & 4095]
  return (u, v, cu, cv, octaves = 1) => {
    let sum = 0
    let all = 0
    let w = 1
    for (let o = 0; o < octaves; o++) {
      const x = fract(u) * cu
      const y = fract(v) * cv
      const x0 = Math.floor(x)
      const y0 = Math.floor(y)
      const fx = x - x0
      const fy = y - y0
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const x1 = (x0 + 1) % cu
      const y1 = (y0 + 1) % cv
      sum += w * lerp(lerp(at(x0, y0, o), at(x1, y0, o), sx), lerp(at(x0, y1, o), at(x1, y1, o), sx), sy)
      all += w
      w *= 0.5
      cu *= 2
      cv *= 2
    }
    return sum / all
  }
}


export const rgb = (hex: number): Rgb => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

/** Each faction's own sign, 0..1 inside it, in a square from -1 to 1 (y up). Drawn for this game. */
export function sigil(faction: FactionId, x: number, y: number): number {
  const d = Math.hypot(x, y)
  const ring = smooth(0.05, 0.025, Math.abs(d - 0.92))
  const edge = 0.02
  let s = 0
  if (faction === 'stone') {
    // two peaks standing in a split block
    const peak = (cx: number, base: number, top: number, w: number): number => smooth(edge, -edge, Math.abs(x - cx) / w - (top - y) / (top - base)) * smooth(base - edge, base + edge, y)
    s = Math.max(peak(-0.18, -0.3, 0.62, 0.52), peak(0.34, -0.3, 0.3, 0.36)) * (1 - smooth(0.05, 0.03, Math.abs(y - 0.12 + x * 0.35)))
    s = Math.max(s, smooth(0.1, 0.07, Math.abs(y + 0.5)) * smooth(0.6, 0.56, Math.abs(x)))
  } else if (faction === 'flame') {
    // three tongues out of one ember
    const tongue = (cx: number, lean: number, top: number, w: number): number => {
      const v = (y + 0.55) / (top + 0.55)
      if (v < 0 || v > 1) return 0
      const mid = cx + lean * v * v + Math.sin(v * 4.4) * 0.06
      return smooth(edge, -edge, Math.abs(x - mid) - w * Math.sin(Math.PI * Math.pow(v, 0.55)) * (1 - v * 0.35))
    }
    s = Math.max(tongue(0, 0.08, 0.78, 0.25), tongue(-0.34, -0.12, 0.34, 0.16), tongue(0.34, 0.14, 0.42, 0.16))
    s *= 1 - smooth(0.15, 0.12, Math.hypot(x, (y + 0.24) * 0.8))
  } else if (faction === 'tide') {
    // three rollers under one crest
    for (let i = 0; i < 3; i++) {
      const mid = -0.46 + i * 0.33 + Math.sin(x * 5.2 + i * 1.9) * 0.1
      s = Math.max(s, smooth(0.085, 0.055, Math.abs(y - mid)) * smooth(0.74 - i * 0.1, 0.68 - i * 0.1, Math.abs(x)))
    }
    s = Math.max(s, smooth(0.13, 0.1, Math.hypot(x - 0.18, y - 0.56)))
  } else {
    // three streams curling off one gust
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(y, x) + (i * Math.PI * 2) / 3
      const w = fract((a - d * 3.1) / (Math.PI * 2)) - 0.5
      s = Math.max(s, smooth(0.3, 0.24, Math.abs(w) * d * 6) * smooth(0.14, 0.2, d) * smooth(0.76, 0.7, d))
    }
  }
  return Math.max(ring, s)
}
