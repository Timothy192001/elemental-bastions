// Seeded noise for the ground's pictures and wear. Pure.
import { clamp } from '../../core/index.ts'

/** A seed of its own for each use of one seed. */
export function mixSeed(seed: number, salt: number): number {
  let h = Math.imul((seed ^ 0x9e3779b9) + Math.imul(salt, 0x85ebca6b), 0xc2b2ae35)
  h ^= h >>> 15
  h = Math.imul(h, 0x27d4eb2f)
  return (h ^ (h >>> 13)) >>> 0
}

/** 0..1 for a whole-numbered place. */
export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const wrap = (v: number, n: number): number => ((v % n) + n) % n
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t
export function smooth(lo: number, hi: number, v: number): number {
  const t = clamp((v - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Smooth noise 0..1; with a `period` it tiles after that many cells. */
export function noise2(x: number, y: number, seed: number, period = 0): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const x0 = period ? wrap(xi, period) : xi
  const x1 = period ? wrap(xi + 1, period) : xi + 1
  const y0 = period ? wrap(yi, period) : yi
  const y1 = period ? wrap(yi + 1, period) : yi + 1
  return mix(mix(hash2(x0, y0, seed), hash2(x1, y0, seed), u), mix(hash2(x0, y1, seed), hash2(x1, y1, seed), u), v)
}

/** Layered noise 0..1; `x` and `y` in cells of the coarsest layer. */
export function fbm(x: number, y: number, seed: number, octaves: number, period = 0): number {
  let sum = 0
  let amp = 0.5
  let all = 0
  let k = 1
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * k, y * k, seed + i * 17, period * k)
    all += amp
    amp *= 0.5
    k *= 2
  }
  return sum / all
}
