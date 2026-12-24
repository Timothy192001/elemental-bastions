// Surfaces made at load, no files: each pattern as tiling colour, normal and roughness maps. The maps are plain
// arrays (`DataTexture`), so they are the same on every device and need no canvas; colour is near white and the
// theme tints it through vertex colours, so all four factions share one set.
import * as THREE from 'three'
import type { DensityTier, WallPattern } from './types.ts'

export type SurfaceId = WallPattern | 'tiles' | 'planks' | 'flags' | 'cobbles' | 'metal' | 'cloth' | 'soil'

/** What a pattern says about one spot: height and shade 0..1, roughness 0..1. */
interface Texel {
  h: number
  shade: number
  rough: number
}

/** How deep each pattern is cut, and how many metres one repeat covers. */
export const SURFACE: Readonly<Record<SurfaceId, { depth: number; tile: number }>> = {
  ashlar: { depth: 3.2, tile: 2.4 },
  basalt: { depth: 4.2, tile: 2.4 },
  render: { depth: 1.1, tile: 3 },
  panel: { depth: 1.6, tile: 3.2 },
  tiles: { depth: 4.6, tile: 1.8 },
  planks: { depth: 2.4, tile: 1.6 },
  flags: { depth: 2.6, tile: 3.4 },
  cobbles: { depth: 3.4, tile: 2.4 },
  metal: { depth: 0.9, tile: 1 },
  cloth: { depth: 0.35, tile: 0.8 },
  soil: { depth: 2, tile: 6 },
}

const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const wrap = (n: number, p: number): number => ((n % p) + p) % p
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Smooth noise that repeats every `px` by `py` cells. */
function noise(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px
  const y = v * py
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = step(0, 1, x - ix)
  const fy = step(0, 1, y - iy)
  const x0 = wrap(ix, px)
  const x1 = (x0 + 1) % px
  const y0 = wrap(iy, py)
  const y1 = (y0 + 1) % py
  return mix(mix(hash(x0, y0, s), hash(x1, y0, s), fx), mix(hash(x0, y1, s), hash(x1, y1, s), fx), fy)
}

const fbm = (u: number, v: number, p: number, s: number): number =>
  noise(u, v, p, p, s) * 0.55 + noise(u, v, p * 2, p * 2, s + 1) * 0.28 + noise(u, v, p * 4, p * 4, s + 2) * 0.17

/** Irregular stones: how far into its stone a spot is, and that stone's own number. */
function stones(u: number, v: number, n: number, s: number): { edge: number; id: number } {
  const x = u * n
  const y = v * n
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let a = 9
  let b = 9
  let id = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, n)
      const cy = wrap(iy + j, n)
      const dx = ix + i + 0.15 + 0.7 * hash(cx, cy, s) - x
      const dy = iy + j + 0.15 + 0.7 * hash(cx, cy, s + 1) - y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d < a) {
        b = a
        a = d
        id = hash(cx, cy, s + 2)
      } else if (d < b) b = d
    }
  }
  return { edge: b - a, id }
}

/** Blocks in courses, joints staggered row by row. */
function courses(u: number, v: number, cols: number, rows: number, s: number): { edge: number; id: number } {
  const y = v * rows
  const row = Math.floor(y)
  const x = u * cols + (row % 2) * 0.5 + (hash(row, 0, s) - 0.5) * 0.3
  const col = Math.floor(x)
  const fx = x - col
  const fy = y - row
  const edge = Math.min(Math.min(fx, 1 - fx) * (rows / cols), Math.min(fy, 1 - fy))
  return { edge, id: hash(wrap(col, cols), row, s + 1) }
}

const PATTERNS: Readonly<Record<SurfaceId, (u: number, v: number) => Texel>> = {
  ashlar: (u, v) => {
    const { edge, id } = courses(u, v, 3, 6, 11)
    const grain = fbm(u, v, 12, 21)
    const face = step(0.02, 0.13, edge)
    return { h: face * (0.72 + id * 0.16) + grain * 0.2, shade: mix(0.52, 0.8 + id * 0.17, face) * (0.86 + grain * 0.24), rough: 0.82 + grain * 0.16 }
  },
  basalt: (u, v) => {
    // Upright columns, each cracked across at its own heights.
    const n = 7
    const x = u * n
    const col = Math.floor(x)
    const f = x - col
    const id = hash(col, 1, 31)
    const cut = 2 + Math.floor(id * 2)
    const y = wrap(v * cut + hash(col, 2, 31), cut)
    const fy = y - Math.floor(y)
    const block = hash(col, Math.floor(y), 32)
    const face = step(0, 0.16, Math.min(f, 1 - f)) * step(0, 0.035, Math.min(fy, 1 - fy))
    const grain = fbm(u, v, 14, 33)
    return { h: face * (0.55 + block * 0.3 + (1 - Math.abs(f - 0.5) * 2) * 0.12) + grain * 0.14, shade: mix(0.42, 0.74 + block * 0.2, face) * (0.84 + grain * 0.3), rough: 0.66 + grain * 0.24 }
  },
  render: (u, v) => {
    const broad = fbm(u, v, 4, 41)
    const fine = fbm(u, v, 24, 42)
    const crack = step(0.018, 0, Math.abs(noise(u, v, 5, 5, 43) - 0.5)) * step(0.5, 0.75, noise(u, v, 3, 3, 44))
    return { h: broad * 0.5 + fine * 0.4 - crack * 0.4, shade: 0.8 + broad * 0.2 + fine * 0.05 - crack * 0.25, rough: 0.88 + fine * 0.1 }
  },
  panel: (u, v) => {
    const { edge, id } = courses(u, v, 2, 4, 51)
    const vein = 1 - step(0, 0.05, Math.abs(fbm(u, v, 4, 52) - 0.5))
    const grain = fbm(u, v, 18, 53)
    const face = step(0.008, 0.045, edge)
    return { h: face * 0.9 + grain * 0.07, shade: mix(0.55, 0.88 + id * 0.1, face) * (0.95 + grain * 0.07) - vein * 0.07, rough: mix(0.85, 0.4 + grain * 0.2 + id * 0.08, face) }
  },
  tiles: (u, v) => {
    // Rounded pan tiles: a ridge and a hollow across, each row riding over the one below it.
    const cols = 8
    const rows = 6
    const x = u * cols
    const y = v * rows
    const id = hash(Math.floor(x), Math.floor(y), 61)
    const lap = 1 - (y - Math.floor(y))
    const round = Math.sin((x - Math.floor(x)) * Math.PI)
    const grain = fbm(u, v, 16, 62)
    return { h: Math.sqrt(round) * 0.6 + lap * 0.32 + grain * 0.06, shade: (0.5 + round * 0.3 + step(0, 0.2, 1 - lap) * 0.16) * (0.84 + id * 0.26) + grain * 0.06, rough: 0.52 + grain * 0.25 + id * 0.1 }
  },
  planks: (u, v) => {
    const n = 6
    const x = u * n
    const col = Math.floor(x)
    const f = x - col
    const id = hash(col, 3, 71)
    const grain = noise(u + id, v, 48, 4, 72) * 0.6 + noise(u, v, 96, 8, 73) * 0.4
    const knot = step(0.82, 0.95, noise(u, v, 12, 5, 74))
    const face = step(0, 0.07, Math.min(f, 1 - f))
    return { h: face * 0.75 + grain * 0.24, shade: mix(0.4, 0.7 + id * 0.24, face) * (0.78 + grain * 0.36) - knot * 0.18, rough: 0.72 + grain * 0.22 }
  },
  flags: (u, v) => {
    const { edge, id } = stones(u, v, 5, 81)
    const grain = fbm(u, v, 16, 84)
    const face = step(0.02, 0.1, edge)
    return { h: face * (0.75 + id * 0.12) + grain * 0.14, shade: mix(0.5, 0.78 + id * 0.18, face) * (0.88 + grain * 0.2), rough: 0.7 + grain * 0.25 }
  },
  cobbles: (u, v) => {
    const { edge, id } = stones(u, v, 9, 91)
    const grain = fbm(u, v, 20, 94)
    const face = step(0, 0.4, edge)
    return { h: face * (0.8 + id * 0.12) + grain * 0.1, shade: mix(0.42, 0.72 + id * 0.24, step(0, 0.16, edge)) * (0.86 + grain * 0.24), rough: 0.68 + grain * 0.26 }
  },
  metal: (u, v) => {
    const dent = stones(u, v, 8, 101).edge
    const grain = fbm(u, v, 16, 104)
    return { h: dent * 0.5 + grain * 0.4, shade: 0.76 + grain * 0.28, rough: 0.34 + grain * 0.36 }
  },
  cloth: (u, v) => {
    const warp = Math.sin(u * 48 * Math.PI * 2) * 0.5 + 0.5
    const weft = Math.sin(v * 48 * Math.PI * 2) * 0.5 + 0.5
    const grain = fbm(u, v, 8, 111)
    return { h: (warp + weft) * 0.4 + grain * 0.2, shade: 0.78 + (warp + weft) * 0.025 + grain * 0.12, rough: 0.92 }
  },
  soil: (u, v) => {
    const broad = fbm(u, v, 4, 121)
    const fine = fbm(u, v, 32, 122)
    const { edge, id } = stones(u, v, 22, 123)
    const pebble = id > 0.72 ? step(0.1, 0.5, edge) : 0
    return { h: broad * 0.35 + fine * 0.35 + pebble * 0.4, shade: 0.62 + broad * 0.26 + fine * 0.16 + pebble * 0.1, rough: 0.95 - pebble * 0.15 }
  },
}

export interface SurfaceMaps {
  map: THREE.DataTexture
  normalMap: THREE.DataTexture
  roughnessMap: THREE.DataTexture
}

/** Texels across, per tier. */
export const SURFACE_SIZE: Readonly<Record<DensityTier, number>> = { low: 128, medium: 256, high: 256 }

function texture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function put(to: Uint8Array, at: number, r: number, g: number, b: number): void {
  to[at] = r
  to[at + 1] = g
  to[at + 2] = b
  to[at + 3] = 255
}

function bake(id: SurfaceId, size: number): SurfaceMaps {
  const heights = new Float32Array(size * size)
  const colour = new Uint8Array(size * size * 4)
  const normal = new Uint8Array(size * size * 4)
  const rough = new Uint8Array(size * size * 4)
  const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255)
  const pattern = PATTERNS[id]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const t = pattern(x / size, y / size)
      heights[i] = t.h
      const c = byte(t.shade)
      put(colour, i * 4, c, c, c)
      const r = byte(t.rough)
      put(rough, i * 4, r, r, r)
    }
  }
  // The same slope whatever the picture's size.
  const k = (SURFACE[id].depth * size) / 256
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = y * size
      const nx = (heights[row + ((x + size - 1) % size)] - heights[row + ((x + 1) % size)]) * k
      const ny = (heights[((y + size - 1) % size) * size + x] - heights[((y + 1) % size) * size + x]) * k
      const l = Math.sqrt(nx * nx + ny * ny + 1)
      put(normal, (row + x) * 4, byte(nx / l / 2 + 0.5), byte(ny / l / 2 + 0.5), byte(1 / l / 2 + 0.5))
    }
  }
  return { map: texture(colour, size, true), normalMap: texture(normal, size, false), roughnessMap: texture(rough, size, false) }
}

const shelf = new Map<string, { maps: SurfaceMaps; users: number }>()

/** A pattern's maps, made once and shared by every city that uses them; give them back with `releaseSurface`. */
export function takeSurface(id: SurfaceId, size: number): SurfaceMaps {
  const key = `${id}-${size}`
  let entry = shelf.get(key)
  if (!entry) shelf.set(key, (entry = { maps: bake(id, size), users: 0 }))
  entry.users++
  return entry.maps
}

/** When the last city lets go of a pattern, its maps are freed. */
export function releaseSurface(id: SurfaceId, size: number): void {
  const key = `${id}-${size}`
  const entry = shelf.get(key)
  if (!entry || --entry.users > 0) return
  shelf.delete(key)
  for (const t of Object.values(entry.maps)) (t as THREE.DataTexture).dispose()
}

/** How many patterns are held now. */
export function surfacesHeld(): number {
  return shelf.size
}
