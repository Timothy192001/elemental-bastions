// The painted surfaces: cut limestone, living cliff, flagstones, cedar, shingles, brass, cloth. No image files and no
// canvas: bytes worked out on the device from plain maths, so the same everywhere (and testable in node).
// Every surface has colour, a normal map, and one map for shade (red), roughness (green) and metal (blue).
// Colours are close to white: the material's colour tints them, so every palette shares one set.
import { makeRng } from '../../core/index.ts'

export type GaleSurface = 'stone' | 'cliff' | 'paving' | 'cedar' | 'shingle' | 'brass' | 'cloth'
export const GALE_SURFACES: readonly GaleSurface[] = ['stone', 'cliff', 'paving', 'cedar', 'shingle', 'brass', 'cloth']

/** Metres one picture covers. Cloth is one picture a flag. */
export const SURFACE_TILE: Readonly<Record<GaleSurface, number>> = {
  stone: 4, cliff: 11, paving: 4, cedar: 1.6, shingle: 2.4, brass: 1, cloth: 1,
}

export interface SurfaceBytes {
  size: number
  albedo: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  orm: Uint8Array<ArrayBuffer>
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const step = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** Tiling noise, about 0..1: `px` by `py` cells at the coarsest, halved `octaves` times. */
function field(size: number, px: number, py: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  let amp = 1
  let sum = 0
  for (let o = 0; o < octaves; o++, px *= 2, py *= 2, amp *= 0.5) {
    if (o > 0 && (px > size || py > size)) break
    const rng = makeRng(seed + o * 101)
    const grid = new Float32Array(px * py)
    for (let i = 0; i < grid.length; i++) grid[i] = rng()
    sum += amp
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * py
      const y0 = Math.floor(fy)
      const ty = fy - y0
      const sy = ty * ty * (3 - 2 * ty)
      const r0 = (y0 % py) * px
      const r1 = ((y0 + 1) % py) * px
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * px
        const x0 = Math.floor(fx)
        const tx = fx - x0
        const sx = tx * tx * (3 - 2 * tx)
        const a = x0 % px
        const b = (x0 + 1) % px
        const top = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * sx
        const low = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * sx
        out[y * size + x] += amp * (top + (low - top) * sy)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum
  return out
}

interface Texel {
  /** metres above the surface */
  h: number
  r: number
  g: number
  b: number
  shade: number
  rough: number
  metal: number
}

/** Rows of laid pieces: for a point, which piece it is on and how far (m) from the joint. */
function courses(rows: number, perRow: number, jitter: number, seed: number) {
  const rng = makeRng(seed)
  const cuts: number[][] = []
  const tone: number[][] = []
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 0.5 + rng() * 0.2
    cuts.push(Array.from({ length: perRow }, (_, i) => (i + off + (rng() - 0.5) * jitter) / perRow))
    tone.push(Array.from({ length: perRow }, () => rng()))
  }
  return (u: number, v: number, metres: number): { edge: number; tone: number; up: number } => {
    const fv = v * rows
    const r = Math.min(rows - 1, Math.floor(fv))
    const up = fv - r
    const row = cuts[r]
    let left = -Infinity
    let right = Infinity
    let which = 0
    for (let i = 0; i < perRow; i++) {
      for (const at of [row[i] - 1, row[i], row[i] + 1]) {
        if (at <= u && at > left) { left = at; which = i }
        if (at > u && at < right) right = at
      }
    }
    const across = Math.min(u - left, right - u) * metres
    const along = (Math.min(up, 1 - up) / rows) * metres
    return { edge: Math.min(across, along), tone: tone[r][which], up }
  }
}

type Paint = (u: number, v: number, i: number, t: Texel) => void

function painter(surface: GaleSurface, size: number): Paint {
  const tile = SURFACE_TILE[surface]
  const fine = field(size, 32, 32, 4, 7)
  const broad = field(size, 3, 3, 5, 19)
  switch (surface) {
    case 'stone': {
      const laid = courses(9, 5, 0.42, 3)
      const drip = field(size, 24, 2, 4, 23)
      return (u, v, i, t) => {
        const c = laid(u, v, tile)
        const worn = c.edge + (fine[i] - 0.5) * 0.02
        const face = step(0.002, 0.02, worn)
        const pit = step(0.66, 0.76, fine[i]) * face
        t.h = face * (0.011 + c.tone * 0.006) + (fine[i] - 0.5) * 0.02 * face + broad[i] * 0.006 - pit * 0.008
        const k = (0.79 + c.tone * 0.15 + (fine[i] - 0.5) * 0.2 + (broad[i] - 0.5) * 0.26 - pit * 0.1) * (0.8 + 0.2 * face)
        const stain = step(0.55, 0.85, drip[i]) * 0.14
        t.r = k * (1 - stain * 0.85)
        t.g = k * (0.985 - stain * 0.8 - c.tone * 0.012)
        t.b = k * (0.955 - stain * 0.9 - (1 - c.tone) * 0.05)
        t.shade = 0.72 + 0.28 * step(0, 0.035, worn)
        t.rough = 0.86 - c.tone * 0.08 + (fine[i] - 0.5) * 0.12
      }
    }
    case 'cliff': {
      const warp = field(size, 2, 4, 5, 31)
      const beds = field(size, 1, 14, 3, 37)
      const crack = field(size, 9, 3, 4, 41)
      const drip = field(size, 20, 1, 4, 43)
      return (_u, v, i, t) => {
        // beds of rock: read the bed noise along a wavy line
        const row = Math.floor((((v + warp[i] * 0.13) % 1) + 1) % 1 * size) * size
        const bed = beds[row + (i % size)]
        const seam = 1 - step(0.0, 0.07, Math.abs(bed - 0.47))
        const split = (1 - step(0.0, 0.03, Math.abs(crack[i] - 0.5))) * step(0.42, 0.62, broad[i])
        t.h = bed * 0.34 + (warp[i] - 0.5) * 0.2 + (fine[i] - 0.5) * 0.22 - seam * 0.03 - split * 0.05
        const k = 0.66 + bed * 0.26 + (fine[i] - 0.5) * 0.34 - seam * 0.06 - split * 0.09
        const ochre = step(0.5, 0.72, broad[i]) * 0.5
        const wet = step(0.6, 0.85, drip[i]) * 0.2
        t.r = k * (1.02 - wet)
        t.g = k * (0.985 - ochre * 0.06 - wet * 0.92)
        t.b = k * (0.955 - ochre * 0.17 - wet * 0.85)
        t.shade = clamp01(0.55 + bed * 0.6 - seam * 0.1 - split * 0.15)
        t.rough = 0.93 - wet * 0.5
      }
    }
    case 'paving': {
      const laid = courses(6, 4, 0.6, 5)
      return (u, v, i, t) => {
        const c = laid(u, v, tile)
        const worn = c.edge + (fine[i] - 0.5) * 0.026
        const face = step(0.003, 0.02, worn)
        t.h = face * (0.014 + c.tone * 0.007) + (broad[i] - 0.5) * 0.02 + (fine[i] - 0.5) * 0.008
        const moss = (1 - face) * step(0.42, 0.6, broad[i])
        const k = (0.76 + c.tone * 0.18 + (fine[i] - 0.5) * 0.15 + (broad[i] - 0.5) * 0.2) * (0.76 + 0.24 * face)
        t.r = k * (1 - moss * 0.35)
        t.g = k * (0.985 - moss * 0.08)
        t.b = k * (0.95 - c.tone * 0.03 - moss * 0.5)
        t.shade = 0.6 + 0.4 * face
        // feet have polished the middle of each flag
        t.rough = 0.88 - step(0.05, 0.3, c.edge) * 0.17
      }
    }
    case 'cedar': {
      const planks = 8
      const grain = field(size, 64, 4, 3, 53)
      const rings = field(size, 16, 2, 4, 59)
      const rng = makeRng(61)
      const tones = Array.from({ length: planks }, () => rng())
      return (u, _v, i, t) => {
        const f = u * planks
        const p = Math.floor(f) % planks
        const edge = (Math.min(f - Math.floor(f), 1 - (f - Math.floor(f))) / planks) * tile
        const face = step(0.001, 0.009, edge)
        const ring = 0.5 + 0.5 * Math.sin((rings[i] * 9 + tones[p] * 5) * 6.283)
        t.h = face * 0.007 + (grain[i] - 0.5) * 0.004 + ring * 0.0012
        const k = (0.76 + tones[p] * 0.2 + (grain[i] - 0.5) * 0.36 - ring * 0.08) * (0.4 + 0.6 * face)
        const silver = step(0.45, 0.75, broad[i]) * 0.22
        t.r = k * (1.02 - silver * 0.1)
        t.g = k * (0.98 + silver * 0.12)
        t.b = k * (0.92 + silver * 0.38)
        t.shade = 0.5 + 0.5 * face
        t.rough = 0.72 + (grain[i] - 0.5) * 0.3 + silver * 0.4
      }
    }
    case 'shingle': {
      const rows = 12
      const laid = courses(rows, 14, 0.5, 11)
      return (u, v, i, t) => {
        const c = laid(u, v, tile)
        const side = step(0.001, 0.008, c.edge)
        // each row lies on the one below: thick at its lower edge
        const lap = 1 - c.up
        const drop = step(0, 0.1, c.up)
        t.h = lap * 0.016 * drop + side * 0.004 + (c.tone - 0.5) * 0.004 + (fine[i] - 0.5) * 0.003
        const lichen = step(0.6, 0.74, broad[i]) * step(0.45, 0.6, fine[i])
        const k = (0.62 + c.tone * 0.36 + (fine[i] - 0.5) * 0.16) * (0.4 + 0.6 * side) * (0.5 + 0.5 * drop)
        t.r = k * (1 + lichen * 0.4)
        t.g = k * (1 + lichen * 0.14)
        t.b = k * (1 - lichen * 0.12)
        t.shade = (0.45 + 0.55 * drop) * (0.6 + 0.4 * side) * (1 - 0.3 * step(0.7, 1, c.up))
        t.rough = 0.56 + c.tone * 0.16 + lichen * 0.25
      }
    }
    case 'brass': {
      const brushed = field(size, 4, 90, 2, 67)
      return (_u, _v, i, t) => {
        const patina = step(0.52, 0.66, broad[i] * 0.72 + fine[i] * 0.28)
        t.h = (brushed[i] - 0.5) * 0.0012 - patina * 0.0006 + (fine[i] - 0.5) * 0.001
        const k = 0.88 + (brushed[i] - 0.5) * 0.12
        t.r = k * (1 - patina * 0.5)
        t.g = k * (1 - patina * 0.16)
        t.b = k * (1 + patina * 0.3)
        t.shade = 1 - patina * 0.15
        t.rough = 0.3 + (brushed[i] - 0.5) * 0.2 + patina * 0.42
        t.metal = 1 - patina * 0.72
      }
    }
    case 'cloth': {
      const threads = size / 4
      return (u, v, i, t) => {
        const warpT = Math.sin(u * threads * 6.283)
        const weft = Math.sin(v * threads * 6.283)
        const over = Math.sin((u + v) * threads * 3.1416) > 0 ? warpT : weft
        const hem = Math.min(u, 1 - u, v, 1 - v)
        const seam = 1 - step(0.004, 0.012, Math.abs(hem - 0.05))
        // the print: three curling strokes of wind under one another, worn by sun
        const du = u - 0.5
        const dv = v - 0.52
        const turn = Math.atan2(dv, du)
        const far = Math.hypot(du, dv)
        const curl = Math.abs(((far * 11 - turn / 6.283 + 8) % 1) - 0.5)
        const ink = step(0.36, 0.46, curl) * (1 - step(0.24, 0.3, far)) * step(0.03, 0.06, far)
        const border = step(0.085, 0.092, hem) * (1 - step(0.108, 0.115, hem))
        const print = Math.max(ink, border) * (0.75 + broad[i] * 0.4)
        t.h = over * 0.0009 + (hem < 0.05 ? 0.0012 : 0) - seam * 0.001
        const k = (0.93 + over * 0.05 + (broad[i] - 0.5) * 0.18) * (1 - seam * 0.3) * (1 - print * 0.42)
        t.r = k
        t.g = k * 0.995
        t.b = k * 0.98
        t.shade = 1 - seam * 0.3
        t.rough = 0.9
      }
    }
  }
}

export function paintSurface(surface: GaleSurface, size: number): SurfaceBytes {
  const paint = painter(surface, size)
  const n = size * size
  const albedo = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const orm = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  const t: Texel = { h: 0, r: 1, g: 1, b: 1, shade: 1, rough: 1, metal: 0 }
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      t.metal = 0
      paint((x + 0.5) / size, (y + 0.5) / size, i, t)
      height[i] = t.h
      const o = i * 4
      albedo[o] = clamp01(t.r) * 255
      albedo[o + 1] = clamp01(t.g) * 255
      albedo[o + 2] = clamp01(t.b) * 255
      orm[o] = clamp01(t.shade) * 255
      orm[o + 1] = clamp01(t.rough) * 255
      orm[o + 2] = clamp01(t.metal) * 255
      albedo[o + 3] = orm[o + 3] = 255
    }
  }
  // slope from the neighbours, in metres a metre
  const k = size / SURFACE_TILE[surface] / 2
  for (let y = 0, i = 0; y < size; y++) {
    const up = ((y + 1) % size) * size
    const down = ((y + size - 1) % size) * size
    for (let x = 0; x < size; x++, i++) {
      const dx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]) * k
      const dy = (height[up + x] - height[down + x]) * k
      const len = 1 / Math.hypot(dx, dy, 1)
      const o = i * 4
      normal[o] = (-dx * len * 0.5 + 0.5) * 255
      normal[o + 1] = (-dy * len * 0.5 + 0.5) * 255
      normal[o + 2] = (len * 0.5 + 0.5) * 255
      normal[o + 3] = 255
    }
  }
  return { size, albedo, normal, orm }
}

/** Soft torn cloud, one channel spread over all four. */
export function paintCloud(size: number): Uint8Array<ArrayBuffer> {
  const a = field(size, 4, 4, 6, 71)
  const out = new Uint8Array(size * size * 4)
  for (let i = 0; i < a.length; i++) out.fill(clamp01((a[i] - 0.22) * 1.7) * 255, i * 4, i * 4 + 4)
  return out
}
