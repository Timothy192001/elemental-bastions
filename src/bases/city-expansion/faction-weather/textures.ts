// The two pictures everything here is drawn with, worked out in code (pure: plain bytes) and shared by
// every city on the page. They are data, not canvases, so node can test them and no file is loaded.
import * as THREE from 'three'
import { clamp, makeRng } from '../../core/index.ts'

export const NOISE_SIZE = 256
export const SPRITE_CELL = 64
const TAU = Math.PI * 2

const smooth = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10)

/** Smooth random hills that repeat after `period` cells, roughly -1..1. */
function gradientNoise(period: number, seed: number): (x: number, y: number) => number {
  const rnd = makeRng(seed)
  const g = Array.from({ length: period * period }, () => {
    const a = rnd() * TAU
    return [Math.cos(a), Math.sin(a)]
  })
  return (x, y) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const fx = x - xi
    const fy = y - yi
    const dot = (ox: number, oy: number): number => {
      const v = g[((yi + oy) % period) * period + ((xi + ox) % period)]
      return v[0] * (fx - ox) + v[1] * (fy - oy)
    }
    const u = smooth(fx)
    const top = dot(0, 0) + (dot(1, 0) - dot(0, 0)) * u
    const low = dot(0, 1) + (dot(1, 1) - dot(0, 1)) * u
    return (top + (low - top) * smooth(fy)) * 1.5
  }
}

/** 1 at scattered points, falling to 0 between them (round heads of cloud); repeats after `period` cells. */
function cellNoise(period: number, seed: number): (x: number, y: number) => number {
  const rnd = makeRng(seed)
  const pts = Array.from({ length: period * period }, () => [rnd(), rnd()])
  return (x, y) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    let best = 9
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const p = pts[((yi + j + period) % period) * period + ((xi + i + period) % period)]
        const dx = xi + i + p[0] - x
        const dy = yi + j + p[1] - y
        best = Math.min(best, dx * dx + dy * dy)
      }
    }
    return 1 - Math.min(1, Math.sqrt(best))
  }
}

type Field = (x: number, y: number) => number

/** Layers of finer and finer noise, `x` and `y` in 0..1. */
function layered(make: (period: number, seed: number) => Field, base: number, octaves: number, seed: number, shape: (v: number) => number = (v) => v): Field {
  const all = Array.from({ length: octaves }, (_, o) => ({ f: make(base << o, seed + o * 101), n: base << o, a: 0.5 ** o }))
  return (x, y) => all.reduce((sum, o) => sum + shape(o.f(x * o.n, y * o.n)) * o.a, 0)
}

/**
 * Tiling noise, RGBA: R soft hills, G thin ridges (cirrus, rays), B round heads (cumulus), A fine grain.
 * Every channel uses the whole 0..255.
 */
export function noisePixels(size = NOISE_SIZE): Uint8Array<ArrayBuffer> {
  const fields: Field[] = [
    layered(gradientNoise, 4, 5, 11),
    layered(gradientNoise, 4, 4, 23, (v) => 1 - Math.abs(v)),
    layered(cellNoise, 5, 4, 37),
    layered(gradientNoise, 16, 3, 53),
  ]
  const out = new Uint8Array(size * size * 4)
  const raw = new Float32Array(size * size)
  fields.forEach((field, c) => {
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < raw.length; i++) {
      const v = field((i % size) / size, Math.floor(i / size) / size)
      raw[i] = v
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    for (let i = 0; i < raw.length; i++) out[i * 4 + c] = Math.round(((raw[i] - lo) / (hi - lo)) * 255)
  })
  return out
}

const dip = (edge0: number, edge1: number, v: number): number => {
  const t = clamp((v - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Distance from a point to a line piece starting at the origin along `a`, `from`..`to` along it. */
function toRay(x: number, y: number, a: number, from: number, to: number): number {
  const t = clamp(x * Math.cos(a) + y * Math.sin(a), from, to)
  return Math.hypot(x - Math.cos(a) * t, y - Math.sin(a) * t)
}

/** A six-armed snow crystal with side branches, soft as if a little out of focus. */
function flake(x: number, y: number): number {
  const r = Math.hypot(x, y)
  const sixth = TAU / 6
  // fold everything into one arm: six arms alike, both sides alike
  let a = Math.atan2(y, x)
  a = Math.abs(a - Math.round(a / sixth) * sixth)
  const px = Math.cos(a) * r
  const py = Math.sin(a) * r
  let d = toRay(px, py, 0, 0, 0.84) - 0.035
  for (const [at, len] of [[0.3, 0.26], [0.52, 0.2], [0.7, 0.11]]) d = Math.min(d, toRay(px - at, py, sixth, 0, len) - 0.026)
  d = Math.min(d, r - 0.16)
  return Math.max(1 - dip(-0.015, 0.075, d), 0.28 * (1 - dip(0, 0.95, r)))
}

/** An uneven speck of dust or ash. */
function mote(x: number, y: number): number {
  const a = Math.atan2(y, x)
  const edge = 0.62 + 0.1 * Math.sin(a * 2 + 0.7) + 0.07 * Math.sin(a * 3 + 2.1) + 0.04 * Math.sin(a * 7)
  return (1 - dip(edge * 0.25, edge, Math.hypot(x, y))) ** 1.2
}

/** A white-hot core in its glow. */
function ember(x: number, y: number): number {
  const r = Math.hypot(x, y)
  return clamp(0.72 * Math.exp(-r * r * 26) + 0.4 * Math.exp(-r * r * 6), 0, 1) * (1 - dip(0.6, 0.95, r))
}

/** A seed on its parachute of hairs. */
function fluff(x: number, y: number): number {
  let v = 0
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * (0.06 + (0.88 * i) / 12)
    const len = 0.78 + 0.1 * Math.sin(i * 2.4)
    v = Math.max(v, 0.75 * (1 - dip(0.008, 0.055, toRay(x, y + 0.12, a, 0, len))))
  }
  v = Math.max(v, 0.9 * (1 - dip(0.012, 0.05, toRay(x, y + 0.12, -Math.PI / 2, 0, 0.5))))
  v = Math.max(v, 1 - dip(0.05, 0.12, Math.hypot(x * 1.5, y + 0.66)))
  return Math.max(v, 0.2 * (1 - dip(0.2, 0.85, Math.hypot(x, y - 0.1))))
}

/** The four sprites side by side, in the order of `SPRITES`; one byte a texel, empty round every edge. */
export function spritePixels(cell = SPRITE_CELL): Uint8Array<ArrayBuffer> {
  const shapes = [flake, mote, ember, fluff]
  const out = new Uint8Array(cell * cell * shapes.length)
  shapes.forEach((shape, s) => {
    for (let j = 0; j < cell; j++) {
      for (let i = 0; i < cell; i++) {
        const x = ((i + 0.5) / cell) * 2 - 1
        const y = ((j + 0.5) / cell) * 2 - 1
        const rim = 1 - dip(0.86, 0.97, Math.max(Math.abs(x), Math.abs(y)))
        out[j * cell * shapes.length + s * cell + i] = Math.round(clamp(shape(x, y) * rim, 0, 1) * 255)
      }
    }
  })
  return out
}

export interface WeatherTextures {
  noise: THREE.DataTexture
  sprites: THREE.DataTexture
}

let shared: WeatherTextures | null = null
let holders = 0

function make(): WeatherTextures {
  const noise = new THREE.DataTexture(noisePixels(), NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  const sprites = new THREE.DataTexture(spritePixels(), SPRITE_CELL * 4, SPRITE_CELL, THREE.RedFormat)
  for (const t of [noise, sprites]) {
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
  }
  noise.name = 'faction-weather-noise'
  sprites.name = 'faction-weather-sprites'
  return { noise, sprites }
}

/** The shared pictures. Every `holdTextures` needs one `dropTextures`; the last one frees them. */
export function holdTextures(): WeatherTextures {
  shared ??= make()
  holders++
  return shared
}

export function dropTextures(): void {
  if (holders === 0 || --holders > 0) return
  shared?.noise.dispose()
  shared?.sprites.dispose()
  shared = null
}

/** How many cities hold them now. */
export function textureHolders(): number {
  return holders
}
