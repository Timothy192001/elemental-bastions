// The Marketplace's scanned-looking surfaces, worked out on the device (pure): wood, woven cloth, hewn stone, hammered
// metal and each faction's paving. Every one tiles, and comes as three pictures: colour, normals, and one with
// occlusion, roughness and metalness in red, green and blue. No files to load, so nothing can be missing.

import type { FactionId } from '../../core/index.ts'

export type SurfaceId = 'wood' | 'cloth' | 'stone' | 'metal' | 'paving'

export interface SurfacePixels {
  readonly size: number
  readonly color: Uint8Array<ArrayBuffer>
  readonly normal: Uint8Array<ArrayBuffer>
  readonly orm: Uint8Array<ArrayBuffer>
}

/** One point of a surface: height (m-ish, for the normals), colour 0-1 as seen, roughness. */
interface Texel { h: number; r: number; g: number; b: number; rough: number }

const lattice = (() => {
  const t = new Float32Array(65536)
  let a = 0x2545f491
  for (let i = 0; i < t.length; i++) {
    a ^= a << 13; a ^= a >>> 17; a ^= a << 5
    t[i] = (a >>> 0) / 4294967296
  }
  return t
})()
const grid = (x: number, y: number, s: number): number => lattice[(x * 157 + y * 7919 + s * 3571) & 65535]
const wrap = (n: number, p: number): number => ((n % p) + p) % p

/** Smooth noise 0-1 over `px` by `py` cells, the same at both ends. */
function noise(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px, y = v * py
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const x0 = wrap(xi, px), x1 = wrap(xi + 1, px), y0 = wrap(yi, py), y1 = wrap(yi + 1, py)
  const a = grid(x0, y0, s) + (grid(x1, y0, s) - grid(x0, y0, s)) * sx
  const b = grid(x0, y1, s) + (grid(x1, y1, s) - grid(x0, y1, s)) * sx
  return a + (b - a) * sy
}

function fbm(u: number, v: number, px: number, py: number, octaves: number, s: number): number {
  let sum = 0, amp = 0.5, all = 0
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(u, v, px << o, py << o, s + o)
    all += amp
    amp *= 0.5
  }
  return sum / all
}

/** The nearest and second nearest of one point a cell, and which cell it was. */
function cells(u: number, v: number, p: number, s: number): { d1: number; d2: number; id: number } {
  const x = u * p, y = v * p
  const xi = Math.floor(x), yi = Math.floor(y)
  let d1 = 9, d2 = 9, id = 0
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(xi + i, p), cy = wrap(yi + j, p)
    const dx = xi + i + 0.15 + 0.7 * grid(cx, cy, s) - x
    const dy = yi + j + 0.15 + 0.7 * grid(cx, cy, s + 1) - y
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d < d1) { d2 = d1; d1 = d; id = grid(cx, cy, s + 2) } else if (d < d2) d2 = d
  }
  return { d1, d2, id }
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const grey = (o: Texel, k: number): void => { o.r = o.g = o.b = k }

/** Grain runs along v. */
function wood(u: number, v: number, o: Texel): void {
  const warp = fbm(u, v, 3, 1, 3, 11)
  const knot = cells(u, v, 2, 23)
  const swirl = knot.id > 0.55 ? Math.exp(-knot.d1 * knot.d1 * 34) : 0
  const ring = Math.sin((u * 9 + warp * 3.2 + swirl * 1.7) * Math.PI * 2)
  const fibre = fbm(u, v, 64, 3, 3, 31)
  const crack = smooth(0.7, 0.78, fbm(u, v, 26, 1, 2, 41)) * smooth(0.4, 0.6, noise(u, v, 5, 4, 43))
  const wear = fbm(u, v, 4, 4, 3, 47)
  const k = 0.8 + ring * 0.055 + (fibre - 0.5) * 0.36 + (wear - 0.5) * 0.24 - swirl * 0.3 - crack * 0.42
  o.h = ring * 0.12 + fibre * 0.62 - crack * 1.5 - swirl * 0.2
  o.r = k * 1.03
  o.g = k * (0.985 - swirl * 0.06)
  o.b = k * (0.95 - (wear < 0.45 ? 0 : (wear - 0.45) * -0.25) - swirl * 0.08)
  o.rough = 0.66 + fibre * 0.22 + crack * 0.2
}

const THREADS = 64
function cloth(u: number, v: number, o: Texel): void {
  const x = u * THREADS, y = v * THREADS
  const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
  const tx = x % 1 - 0.5, ty = y % 1 - 0.5
  const across = over ? tx : ty, along = over ? ty : tx
  const bump = Math.sqrt(Math.max(0, 1 - across * across * 3.4)) * (0.72 + 0.28 * Math.cos(along * Math.PI))
  const slub = noise(u, v, over ? THREADS : 6, over ? 6 : THREADS, 53)
  const stain = fbm(u, v, 3, 3, 4, 59)
  o.h = bump * (0.75 + slub * 0.5)
  grey(o, 0.77 + bump * 0.12 + (slub - 0.5) * 0.12 + (stain - 0.5) * 0.16)
  o.b *= 0.985
  o.rough = 0.88 + (1 - bump) * 0.1
}

function stone(u: number, v: number, o: Texel): void {
  const big = fbm(u, v, 3, 3, 4, 61)
  const fine = fbm(u, v, 28, 28, 3, 67)
  const tool = noise(u + v * 0.5, v, 9, 46, 71)
  const pit = smooth(0.74, 0.9, noise(u, v, 48, 48, 73))
  o.h = big * 2.6 + fine * 0.75 + tool * 0.3 - pit * 0.55
  const k = 0.8 + (big - 0.5) * 0.34 + (fine - 0.5) * 0.2 + (tool - 0.5) * 0.05 - pit * 0.12
  const warm = (noise(u, v, 3, 3, 83) - 0.5) * 0.1
  o.r = k * (1 + warm)
  o.g = k
  o.b = k * (1 - warm)
  o.rough = 0.82 + fine * 0.16
}

function metal(u: number, v: number, o: Texel): void {
  const dent = cells(u, v, 9, 89)
  const scratch = smooth(0.8, 0.9, noise(u, v, 120, 5, 97)) * 0.6 + smooth(0.82, 0.92, noise(u, v, 6, 110, 101)) * 0.5
  const tarnish = smooth(0.45, 0.75, fbm(u, v, 4, 4, 4, 103))
  o.h = Math.min(dent.d1, 0.62) * 1.25 - scratch * 0.12
  const k = 0.92 - tarnish * 0.34 + scratch * 0.1 + (dent.id - 0.5) * 0.06
  o.r = k * (1 + tarnish * 0.05)
  o.g = k
  o.b = k * (1 - tarnish * 0.07)
  o.rough = 0.3 + tarnish * 0.36 + scratch * 0.12
}

interface Paving { base: readonly [number, number, number]; joint: readonly [number, number, number]; rows: number; per: number; gap: number; soft: number; spread: number; rough: number }
/** Slate flags with moss in the joints; cut basalt with ember-red dust; pale damp flagstone; narrow sun-bleached setts. */
const PAVING: Readonly<Record<FactionId, Paving>> = {
  stone: { base: [0.47, 0.465, 0.435], joint: [0.29, 0.295, 0.235], rows: 7, per: 5, gap: 0.022, soft: 0.05, spread: 0.13, rough: 0.82 },
  flame: { base: [0.3, 0.28, 0.27], joint: [0.2, 0.165, 0.15], rows: 9, per: 9, gap: 0.022, soft: 0.06, spread: 0.14, rough: 0.76 },
  tide: { base: [0.6, 0.625, 0.615], joint: [0.4, 0.435, 0.425], rows: 6, per: 4, gap: 0.018, soft: 0.04, spread: 0.08, rough: 0.58 },
  gale: { base: [0.6, 0.55, 0.46], joint: [0.41, 0.375, 0.3], rows: 16, per: 7, gap: 0.045, soft: 0.1, spread: 0.12, rough: 0.86 },
}

function paving(faction: FactionId): (u: number, v: number, o: Texel) => void {
  const p = PAVING[faction]
  return (u, v, o) => {
    const wob = (fbm(u, v, 12, 12, 2, 107) - 0.5) * 0.09
    let edge: number, id: number
    if (faction === 'flame') {
      const c = cells(u + wob * 0.1, v + wob * 0.1, p.rows, 109)
      edge = (c.d2 - c.d1) * 0.62
      id = c.id
    } else {
      const y = v * p.rows + wob
      const row = Math.floor(y)
      const r = wrap(row, p.rows)
      // each row is shifted, and its slabs are not all as wide
      const x = u * p.per + grid(r, 3, 113) + wob
      const col = Math.floor(x)
      const c = wrap(col, p.per)
      const left = (grid(c, r, 127) - 0.5) * 0.34, right = (grid(wrap(c + 1, p.per), r, 127) - 0.5) * 0.34
      const fx = x - col
      const slab = fx < left ? c - 1 : fx > 1 + right ? c + 1 : c
      const ratio = p.rows / p.per
      edge = Math.min(Math.min(Math.abs(fx - left), Math.abs(1 + right - fx)) * ratio, y - row, 1 - (y - row))
      id = grid(wrap(slab, p.per), r, 131)
    }
    const top = smooth(p.gap * 0.55, p.gap + p.soft, edge)
    const big = fbm(u, v, 5, 5, 4, 137), fine = fbm(u, v, 40, 40, 3, 139)
    const chip = cells(u, v, 16, 149)
    o.h = top * 1.5 + top * (big * 1.5 + fine * 0.45 + (id - 0.5) * 0.8 + Math.min(chip.d1, 0.4) * 0.5) + (1 - top) * fine * 1.1
    const k = 1 + (id - 0.5) * p.spread * 2 + (big - 0.5) * 0.34 + (fine - 0.5) * 0.26
    const j = 0.75 + fine * 0.6
    const dirt = smooth(0.5, 0.72, fbm(u, v, 3, 3, 3, 151)) * 0.3
    const mix = (i: 0 | 1 | 2): number => {
      const slab = p.base[i] * k
      return (slab + (p.joint[i] * 1.5 - slab) * dirt) * top + p.joint[i] * j * (1 - top)
    }
    o.r = mix(0)
    o.g = mix(1)
    o.b = mix(2)
    o.rough = p.rough + (1 - top) * 0.2 + (fine - 0.5) * 0.2
  }
}

/** How strongly heights become slopes. */
const RELIEF: Readonly<Record<SurfaceId, number>> = { wood: 1.5, cloth: 1.35, stone: 2.2, metal: 2, paving: 1.7 }

const byte = (n: number): number => Math.max(0, Math.min(255, Math.round(n * 255)))

export function surfacePixels(id: SurfaceId, size: number, faction: FactionId = 'stone'): SurfacePixels {
  const at = { wood, cloth, stone, metal, paving: paving(faction) }[id]
  const color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4), orm = new Uint8Array(size * size * 4)
  const h = new Float32Array(size * size)
  const o: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1 }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    at((x + 0.5) / size, (y + 0.5) / size, o)
    h[i] = o.h
    color[i * 4] = byte(o.r)
    color[i * 4 + 1] = byte(o.g)
    color[i * 4 + 2] = byte(o.b)
    color[i * 4 + 3] = 255
    orm[i * 4 + 1] = byte(o.rough)
    orm[i * 4 + 2] = 255
    orm[i * 4 + 3] = 255
  }
  const k = (RELIEF[id] * size) / 512
  const H = (x: number, y: number): number => h[wrap(y, size) * size + wrap(x, size)]
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * k, dy = (H(x, y - 1) - H(x, y + 1)) * k
    const n = 1 / Math.sqrt(dx * dx + dy * dy + 1)
    normal[i * 4] = byte(dx * n * 0.5 + 0.5)
    normal[i * 4 + 1] = byte(dy * n * 0.5 + 0.5)
    normal[i * 4 + 2] = byte(n * 0.5 + 0.5)
    normal[i * 4 + 3] = 255
    // hollows see less of the sky
    const r = 3
    const round = (H(x - r, y) + H(x + r, y) + H(x, y - r) + H(x, y + r)) / 4
    orm[i * 4] = byte(1 - Math.max(0, round - h[i]) * 0.55)
  }
  return { size, color, normal, orm }
}
