// Pictures made in code: the leaf sheet, bark and rock, each with its normals. Pure: bytes only, so node can test them.
import { makeRng, type Rng } from '../../core/index.ts'
import type { BarkKind, FloraTheme, LeafShape } from './theme.ts'

type Rgb = [number, number, number]

const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const step = (lo: number, hi: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

// ---- The leaf sheet -------------------------------------------------------------------------------------------------

/** What is in each cell of the sheet (`COLS` x `ROWS`, from the bottom left). */
export const CELL = { canopy: 0, canopyB: 1, hang: 2, shrub: 3, ivy: 4, ivyB: 5, single: 6, tuft: 7 } as const
export type CellId = (typeof CELL)[keyof typeof CELL]
export const COLS = 4
export const ROWS = 2
/** Leaves are cut out where the sheet's alpha is under this. */
export const CUT = 0.5

export interface Sheet {
  width: number
  height: number
  color: Uint8Array
  normal: Uint8Array
}

type Outline = 'lance' | 'oval' | 'petals' | 'maple' | 'ivy'

/** How far inside a leaf a point is, about in shares of its length: above 0 is leaf. `u` 0..1 along it, `v` across. */
function inside(shape: Outline, u: number, v: number, slim: number): number {
  if (shape === 'lance' || shape === 'oval') {
    if (u <= 0 || u >= 1) return -1
    const w = slim * 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(u, shape === 'lance' ? 0.72 : 0.8)), shape === 'lance' ? 0.9 : 0.62)
    return w - Math.abs(v)
  }
  const cu = u - (shape === 'petals' ? 0.5 : 0.36)
  const r = Math.hypot(cu, v)
  const a = Math.atan2(v, cu)
  if (shape === 'petals') return 0.5 * (0.5 + 0.5 * Math.pow(Math.abs(Math.cos(a * 2.5)), 0.55)) - r
  // Lobes round the stalk's end, the middle one longest.
  let edge = 0.1
  const lobes = shape === 'maple' ? [[0, 0.62, 5.2], [0.86, 0.54, 5.2], [-0.86, 0.54, 5.2], [1.8, 0.37, 5], [-1.8, 0.37, 5]] : [[0, 0.6, 2.3], [1.05, 0.44, 2.6], [-1.05, 0.44, 2.6], [2.2, 0.36, 2.4], [-2.2, 0.36, 2.4]]
  for (const [at, reach, sharp] of lobes) {
    const off = Math.abs(a - at)
    if (off < 1.2) edge = Math.max(edge, reach * Math.max(0, 1 - (shape === 'maple' ? off * sharp * 0.2 + off * off * 0.35 : off * off * sharp * 0.42)))
  }
  if (shape === 'maple') edge *= 1 + 0.07 * Math.sin(a * 34)
  return edge - r
}

class Cell {
  private readonly s: Sheet
  private readonly x0: number
  private readonly y0: number
  readonly size: number

  constructor(s: Sheet, cell: CellId, size: number) {
    this.s = s
    this.size = size
    this.x0 = (cell % COLS) * size
    this.y0 = Math.floor(cell / COLS) * size
  }

  /** The colour under the cut-out parts, so far-off leaves have no dark edge. */
  fill(c: Rgb): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const i = ((this.y0 + y) * this.s.width + this.x0 + x) * 4
        this.s.color[i] = c[0]
        this.s.color[i + 1] = c[1]
        this.s.color[i + 2] = c[2]
      }
    }
  }

  private put(px: number, py: number, cover: number, c: Rgb, nx: number, ny: number): void {
    const i = ((this.y0 + py) * this.s.width + this.x0 + px) * 4
    const { color, normal } = this.s
    for (let k = 0; k < 3; k++) color[i + k] = Math.min(255, Math.max(0, mix(color[i + k], c[k], cover)))
    color[i + 3] = Math.max(color[i + 3], Math.round(cover * 255))
    normal[i] = mix(normal[i], 127.5 + nx * 127.5, cover)
    normal[i + 1] = mix(normal[i + 1], 127.5 + ny * 127.5, cover)
    normal[i + 2] = mix(normal[i + 2], 127.5 + Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny)) * 127.5, cover)
  }

  /** One leaf from its stalk's end (`x`, `y`, 0..1 of the cell), pointing along `angle`. `tall` is the cell's own shape on a card. */
  leaf(shape: Outline, x: number, y: number, angle: number, length: number, slim: number, c: Rgb, rnd: Rng, tall = 1): void {
    const n = this.size
    const ca = Math.cos(angle)
    const sa = Math.sin(angle)
    const reach = shape === 'lance' || shape === 'oval' ? 1.02 : 1.05
    const x1 = Math.max(1, Math.floor((x - length * reach) * n))
    const x2 = Math.min(n - 2, Math.ceil((x + length * reach) * n))
    const y1 = Math.max(1, Math.floor((y - (length * reach) / tall) * n))
    const y2 = Math.min(n - 2, Math.ceil((y + (length * reach) / tall) * n))
    const soft = 1 / (n * length)
    const tiltX = (rnd() - 0.5) * 0.5
    const tiltY = (rnd() - 0.5) * 0.5
    const veins = shape === 'lance' ? 0 : 9
    for (let py = y1; py <= y2; py++) {
      for (let px = x1; px <= x2; px++) {
        const dx = (px + 0.5) / n - x
        const dy = ((py + 0.5) / n - y) * tall
        const u = (dx * ca + dy * sa) / length
        const v = (-dx * sa + dy * ca) / length
        const d = inside(shape, u, v, slim)
        if (d < -soft * 3) continue
        const i = ((this.y0 + py) * this.s.width + this.x0 + px) * 4
        // A soft shade on whatever lies under its edge.
        if (d < soft && this.s.color[i + 3] > 0) for (let k = 0; k < 3; k++) this.s.color[i + k] *= 0.86
        const cover = step(-soft, soft, d)
        if (cover <= 0) continue
        const rib = 1 - step(0, 0.035, Math.abs(v))
        const vein = veins > 0 ? Math.pow(Math.abs(Math.sin((u * veins - Math.abs(v) * veins * 0.9) * Math.PI)), 8) : 0
        const rim = step(0, 0.05, d)
        const light = (0.8 + 0.2 * rim) * (1 + 0.16 * rib - 0.1 * vein) * (0.92 + 0.16 * u)
        const fold = Math.max(-0.7, Math.min(0.7, v * (shape === 'petals' ? 1.1 : 2.2)))
        this.put(px, py, cover, [c[0] * light, c[1] * light, c[2] * light], -sa * fold + tiltX, ca * fold + tiltY)
      }
    }
  }

  twig(xa: number, ya: number, xb: number, yb: number, wa: number, wb: number, c: Rgb, tall = 1): void {
    const n = this.size
    const steps = Math.ceil(Math.hypot(xb - xa, yb - ya) * n * 1.5)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const w = Math.max(0.6 / n, mix(wa, wb, t) / 2)
      const x = mix(xa, xb, t)
      const y = mix(ya, yb, t)
      const wy = Math.max(0.6 / n, w / tall)
      for (let py = Math.max(1, Math.floor((y - wy) * n)); py <= Math.min(n - 2, (y + wy) * n); py++) {
        for (let px = Math.max(1, Math.floor((x - w) * n)); px <= Math.min(n - 2, (x + w) * n); px++) {
          const off = ((px + 0.5) / n - x) / w
          const l = 1 - 0.35 * Math.abs(off)
          this.put(px, py, 1, [c[0] * l, c[1] * l, c[2] * l], Math.max(-0.7, Math.min(0.7, off * 0.7)), 0)
        }
      }
    }
  }
}

const TAU = Math.PI * 2

function shade(set: readonly [number, number, number], t: number): Rgb {
  const [a, b, c] = [rgb(set[0]), rgb(set[1]), rgb(set[2])]
  return t < 0.5 ? mixRgb(a, b, t * 2) : mixRgb(b, c, t * 2 - 1)
}

/** A round spray that covers its whole card: twigs from the middle, dark leaves under, bright ones on top. */
function spray(cell: Cell, shape: LeafShape, t: FloraTheme, rnd: Rng, flecks: number): void {
  const wood = mixRgb(rgb(t.colors.bark), [30, 24, 20], 0.35)
  const twigs = 9
  const ends: { x: number; y: number; a: number }[] = []
  for (let i = 0; i < twigs; i++) {
    const a = (i / twigs) * TAU + (rnd() - 0.5) * 0.5
    const l = 0.26 + rnd() * 0.12
    const x = 0.5 + Math.cos(a) * l
    const y = 0.5 + Math.sin(a) * l
    cell.twig(0.5, 0.5, x, y, shape === 'willow' ? 0.008 : 0.016, 0.006, wood)
    ends.push({ x, y, a })
  }
  if (shape === 'needle') {
    // Tufts of long needles, each tuft a fan round the end of its twig.
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 13; i++) {
        const e = ends[i % ends.length]
        const back = i < ends.length ? rnd() * 0.12 : 0.2 + rnd() * 0.18
        const x = e.x - Math.cos(e.a) * back
        const y = e.y - Math.sin(e.a) * back
        for (let k = 0; k < 17; k++) {
          const a = e.a + (rnd() - 0.5) * (layer === 0 ? 4.6 : 3)
          const c = rnd() < 0.05 * flecks ? rgb(t.colors.fleck) : shade(t.colors.leaf, 0.12 + layer * 0.3 + rnd() * 0.28)
          cell.leaf('lance', x, y, a, 0.12 + rnd() * 0.07, 0.085, c, rnd)
        }
      }
    }
    return
  }
  const [outline, n, long, slim]: [Outline, number, number, number] =
    shape === 'maple' ? ['maple', 34, 0.2, 1] : shape === 'willow' ? ['lance', 130, 0.14, 0.22] : ['petals', 78, 0.105, 1]
  if (shape === 'blossom') {
    // A few young leaves behind the flowers.
    for (let i = 0; i < 18; i++) {
      const a = rnd() * TAU
      const r = 0.12 + rnd() * 0.24
      cell.leaf('oval', 0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, a + (rnd() - 0.5), 0.13, 0.42, mixRgb(rgb(t.colors.fleck), [60, 70, 40], rnd() * 0.6), rnd)
    }
  }
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU
    const r = Math.sqrt(rnd()) * (outline === 'petals' ? 0.42 : 0.34)
    const up = i / n
    const c = outline !== 'petals' && rnd() < 0.09 * flecks ? rgb(t.colors.fleck) : shade(t.colors.leaf, Math.min(1, 0.05 + up * 0.75 + rnd() * 0.25))
    const l = long * (0.75 + rnd() * 0.45)
    const x = 0.5 + Math.cos(a) * r
    const y = 0.5 + Math.sin(a) * r
    if (outline === 'petals') {
      cell.leaf('petals', x - l / 2, y, rnd() * 0.6 - 0.3, l, 1, c, rnd)
      cell.leaf('oval', x - l * 0.13, y, 0, l * 0.26, 0.9, mixRgb(rgb(t.colors.leaf[0]), [150, 60, 80], 0.4), rnd)
    } else cell.leaf(outline, x, y, a + (rnd() - 0.5) * 1.6, l, slim, c, rnd)
  }
}

/** Every leaf a faction needs, on one sheet: one texture and one material for all that is green. */
export function paintLeaves(t: FloraTheme, cell: number): Sheet {
  const width = cell * COLS
  const height = cell * ROWS
  const s: Sheet = { width, height, color: new Uint8Array(width * height * 4), normal: new Uint8Array(width * height * 4) }
  for (let i = 0; i < s.normal.length; i += 4) {
    s.normal[i] = 128
    s.normal[i + 1] = 128
    s.normal[i + 2] = 255
    s.normal[i + 3] = 255
  }
  const rnd = makeRng(0x1eaf)
  const at = (id: CellId, base: readonly [number, number, number]): Cell => {
    const c = new Cell(s, id, cell)
    c.fill(shade(base, 0.4))
    return c
  }
  const col = t.colors

  spray(at(CELL.canopy, col.leaf), t.leafShape, t, rnd, 0.6)
  spray(at(CELL.canopyB, col.leaf), t.leafShape, t, rnd, 2)

  // Hanging strands (a willow's), or the long leaves of a cane: narrow leaves off thin stems, on a tall card.
  const canes = t.leafShape === 'blossom'
  const hangTone = canes ? col.shrub : col.leaf
  const hang = at(CELL.hang, hangTone)
  const tall = canes ? 1 : 3
  for (let i = 0; i < 6; i++) {
    let x = 0.13 + i * 0.148 + (rnd() - 0.5) * 0.04
    const low = 0.03 + rnd() * 0.26
    const bow = (rnd() - 0.5) * 0.1
    let y = 0.99
    const d = 0.02
    while (y - d > low) {
      const nx = x + bow * d * 2
      hang.twig(x, y, nx, y - d, 0.011, 0.009, mixRgb(rgb(hangTone[0]), rgb(col.bark), 0.4), tall)
      const n = canes ? (rnd() < 0.3 ? 2 : 0) : 2
      for (let k = 0; k < n; k++) {
        const side = k % 2 === 0 ? 1 : -1
        hang.leaf('lance', nx, y - d, -Math.PI / 2 + side * (0.35 + rnd() * 0.5), (canes ? 0.24 : 0.12) * (0.75 + rnd() * 0.45), canes ? 0.17 : 0.24, shade(hangTone, 0.15 + rnd() * 0.8), rnd, tall)
      }
      x = nx
      y -= d
    }
  }

  // Shrubs: small rounded leaves, with flowers between them.
  const shrub = at(CELL.shrub, col.shrub)
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU
    shrub.twig(0.5, 0.5, 0.5 + Math.cos(a) * 0.36, 0.5 + Math.sin(a) * 0.36, 0.014, 0.006, [70, 54, 40])
  }
  for (let i = 0; i < 95; i++) {
    const a = rnd() * TAU
    const r = Math.sqrt(rnd()) * 0.38
    shrub.leaf('oval', 0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, a + (rnd() - 0.5) * 1.4, 0.09 + rnd() * 0.05, 0.52, shade(col.shrub, Math.min(1, (i / 95) * 0.75 + rnd() * 0.3)), rnd)
  }
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU
    const r = 0.1 + rnd() * 0.26
    const x = 0.5 + Math.cos(a) * r
    const y = 0.5 + Math.sin(a) * r
    shrub.leaf('petals', x - 0.04, y, rnd(), 0.08, 1, rgb(col.flower), rnd)
    shrub.leaf('oval', x - 0.01, y, 0, 0.022, 0.9, [190, 140, 50], rnd)
  }

  // Ivy: a stem winding down the card, lobed leaves pressed over each other.
  for (const id of [CELL.ivy, CELL.ivyB] as const) {
    const ivy = at(id, col.ivy)
    for (let k = 0; k < 3; k++) {
      let x = 0.25 + k * 0.25
      for (let y = 0.96; y > 0.06; y -= 0.05) {
        const nx = Math.min(0.88, Math.max(0.12, x + (rnd() - 0.5) * 0.09))
        ivy.twig(x, y, nx, y - 0.05, 0.014, 0.01, [84, 66, 48])
        x = nx
      }
    }
    const n = id === CELL.ivy ? 46 : 30
    for (let i = 0; i < n; i++) {
      const x = 0.13 + rnd() * 0.74
      const y = 0.16 + rnd() * 0.76
      const c = id === CELL.ivyB && rnd() < 0.2 ? mixRgb(shade(col.ivy, 0.8), rgb(col.fleck), 0.6) : shade(col.ivy, Math.min(1, (i / n) * 0.7 + rnd() * 0.35))
      ivy.leaf('ivy', x, y, -Math.PI / 2 + (rnd() - 0.5) * 1.7, 0.15 + rnd() * 0.08, 1, c, rnd)
    }
  }

  // One leaf alone, for the wind and the ground.
  const one = at(CELL.single, col.leaf)
  const loose = mixRgb(rgb(col.drift[0]), rgb(col.drift[1]), 0.5)
  if (t.leafShape === 'maple') one.leaf('maple', 0.5, 0.18, Math.PI / 2, 0.8, 1, loose, rnd)
  else one.leaf('oval', 0.5, 0.05, Math.PI / 2, 0.9, t.leafShape === 'blossom' ? 0.72 : t.leafShape === 'willow' ? 0.3 : 0.2, loose, rnd)

  // Grass that grows out of the bottom of its card.
  const tuft = at(CELL.tuft, col.grass)
  for (let i = 0; i < 46; i++) {
    const a = Math.PI / 2 + (rnd() - 0.5) * 1.35
    tuft.leaf('lance', 0.5 + (rnd() - 0.5) * 0.34, -0.03, a, 0.5 + rnd() * 0.45, 0.075, shade(col.grass, Math.min(1, (i / 46) * 0.7 + rnd() * 0.3)), rnd)
  }
  return s
}

export interface Level { data: Uint8Array; width: number; height: number }

function half(from: Level): Level {
  const width = from.width / 2
  const height = from.height / 2
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = (y * 2 * from.width + x * 2) * 4
      const b = a + from.width * 4
      for (let k = 0; k < 4; k++) data[(y * width + x) * 4 + k] = (from.data[a + k] + from.data[a + 4 + k] + from.data[b + k] + from.data[b + 4 + k] + 2) >> 2
    }
  }
  return { data, width, height }
}

/** The share of one cell that is not cut out, with its alpha made `k` times as strong. */
export function coverage(level: Level, cell: number, k = 1): number {
  const size = level.width / COLS
  const x0 = (cell % COLS) * size
  const y0 = Math.floor(cell / COLS) * size
  let n = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (level.data[((y0 + y) * level.width + x0 + x) * 4 + 3] * k >= CUT * 255) n++
  return n / (size * size)
}

/**
 * The sheet's smaller copies. Plain halving thins cut-out leaves until a far tree is bare, so each copy's alpha is
 * raised until as much of every cell is left as in the full picture. They stop before two cells would run together.
 */
export function leafLevels(sheet: Sheet, data: Uint8Array, keepCover: boolean): Level[] {
  const first: Level = { data, width: sheet.width, height: sheet.height }
  const out = [first]
  const want = keepCover ? Array.from({ length: COLS * ROWS }, (_, c) => coverage(first, c)) : []
  let raw = first
  while (raw.width / COLS > 8) {
    raw = half(raw)
    const level: Level = { ...raw, data: raw.data.slice() }
    const size = raw.width / COLS
    want.forEach((share, c) => {
      let lo = 0.5
      let hi = 6
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2
        if (coverage(raw, c, mid) < share) lo = mid
        else hi = mid
      }
      const x0 = (c % COLS) * size
      const y0 = Math.floor(c / COLS) * size
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = ((y0 + y) * raw.width + x0 + x) * 4 + 3
          level.data[i] = Math.min(255, raw.data[i] * hi)
        }
      }
    })
    out.push(level)
  }
  return out
}

// ---- Bark and rock --------------------------------------------------------------------------------------------------

export interface Surface {
  size: number
  color: Uint8Array
  normal: Uint8Array
  /** three.js reads roughness from green. */
  rough: Uint8Array
  glow: Uint8Array | null
}

const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const wrap = (v: number, n: number): number => ((v % n) + n) % n

/** Smooth noise 0..1 that repeats: `nx`, `ny` cells across the picture. */
function noise(u: number, v: number, nx: number, ny: number, seed: number): number {
  const x = u * nx
  const y = v * ny
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = step(0, 1, x - ix)
  const fy = step(0, 1, y - iy)
  const at = (a: number, b: number): number => hash(wrap(ix + a, nx), wrap(iy + b, ny), seed)
  return mix(mix(at(0, 0), at(1, 0), fx), mix(at(0, 1), at(1, 1), fx), fy)
}

function layered(u: number, v: number, nx: number, ny: number, seed: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let all = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise(u, v, nx << i, ny << i, seed + i) * amp
    all += amp
    amp *= 0.5
  }
  return sum / all
}

/** Cells: how near the line between two of them (0 on it), and a number of the cell's own. */
function cells(u: number, v: number, nx: number, ny: number, seed: number): { edge: number; own: number } {
  const x = u * nx
  const y = v * ny
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let a = 9
  let b = 9
  let own = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, nx)
      const cy = wrap(iy + j, ny)
      const d = Math.hypot(ix + i + 0.15 + 0.7 * hash(cx, cy, seed) - x, iy + j + 0.15 + 0.7 * hash(cx, cy, seed + 7) - y)
      if (d < a) {
        b = a
        a = d
        own = hash(cx, cy, seed + 13)
      } else if (d < b) b = d
    }
  }
  return { edge: b - a, own }
}

interface Texel { high: number; light: number; warm: number; rough: number; glow: number }

function barkAt(kind: BarkKind, u: number, v: number): Texel {
  const bend = (layered(u, v, 3, 2, 11) - 0.5) * 0.12
  const fine = layered(u, v, 16, 6, 23, 3)
  if (kind === 'plated') {
    const c = cells(u + bend * 1.6 + (fine - 0.5) * 0.05, v + bend, 7, 3, 3)
    const plate = step(0.02, 0.3, c.edge)
    const flake = layered(u, v, 8, 14, 5, 3)
    return { high: plate * (0.4 + c.own * 0.3) + flake * 0.5 + fine * 0.2, light: 0.46 + plate * 0.24 + (flake - 0.5) * 0.62 + (fine - 0.5) * 0.3 + (c.own - 0.5) * 0.16, warm: plate * 0.6 + c.own * 0.4, rough: 0.95 - plate * 0.12, glow: 0 }
  }
  if (kind === 'charred') {
    const c = cells(u + bend, v + bend * 0.5, 6, 5, 9)
    const block = step(0.02, 0.17, c.edge)
    const check = Math.pow(noise(u, v, 6, 40, 31), 2)
    const hot = step(0.42, 0.66, layered(u, v, 3, 3, 41, 2))
    return { high: block * (0.7 + c.own * 0.3) + fine * 0.16 - check * 0.12, light: 0.3 + block * 0.34 + (fine - 0.5) * 0.36 + (c.own > 0.72 ? 0.22 : 0), warm: 0.35, rough: 0.72 + 0.24 * fine, glow: hot * (1 - step(0.03, 0.15, c.edge)) }
  }
  if (kind === 'ridged') {
    const x = u * 8 + (layered(u, v, 4, 3, 17) - 0.5) * 2.6
    const ridge = 1 - Math.pow(Math.abs(2 * (x - Math.floor(x)) - 1), 1.6)
    const split = step(0.6, 0.72, noise(u, v, 8, 9, 19))
    const h = ridge * (1 - split * 0.55)
    return { high: h + fine * 0.22, light: 0.34 + h * 0.46 + (fine - 0.5) * 0.3, warm: 0.3 + fine * 0.3, rough: 0.97 - h * 0.08, glow: 0 }
  }
  // Smooth bark with the short level scars of a fruit tree.
  const band = noise(u, v, 5, 26, 29)
  const scar = step(0.68, 0.8, band)
  return { high: 0.4 + layered(u, v, 3, 5, 37) * 0.35 + scar * 0.3 + fine * 0.06, light: 0.7 + (layered(u, v, 4, 9, 43) - 0.5) * 0.4 - scar * 0.26 + (fine - 0.5) * 0.16, warm: scar * 0.8 + 0.3, rough: 0.62 + scar * 0.3, glow: 0 }
}

function rockAt(u: number, v: number): Texel {
  const grain = layered(u, v, 32, 32, 51, 3)
  const broad = layered(u, v, 4, 4, 53, 4)
  const c = cells(u + (broad - 0.5) * 0.14, v + (grain - 0.5) * 0.03, 3, 3, 57)
  const crack = (1 - step(0.004, 0.035, c.edge)) * step(0.45, 0.62, noise(u, v, 4, 4, 59))
  const pit = step(0.76, 0.86, noise(u, v, 40, 40, 61))
  const fleck = step(0.86, 0.93, noise(u, v, 80, 80, 67))
  return { high: broad * 0.6 + grain * 0.22 - crack * 0.4 - pit * 0.08, light: 0.68 + (broad - 0.5) * 0.36 + (grain - 0.5) * 0.24 - crack * 0.26 - pit * 0.07 + fleck * 0.1, warm: broad, rough: 0.86 + (grain - 0.5) * 0.2 - fleck * 0.25, glow: 0 }
}

/** A square that repeats. Its colour is near grey: each model brings its own tone in its vertex colours. */
export function paintSurface(kind: BarkKind | 'rock', size: number): Surface {
  const n = size * size
  const high = new Float32Array(n)
  const s: Surface = { size, color: new Uint8Array(n * 4), normal: new Uint8Array(n * 4), rough: new Uint8Array(n * 4), glow: kind === 'charred' ? new Uint8Array(n * 4) : null }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const t = kind === 'rock' ? rockAt(x / size, y / size) : barkAt(kind, x / size, y / size)
      high[i] = t.high
      const l = Math.min(1, Math.max(0.06, t.light)) * 255
      s.color.set([Math.min(255, l * (0.98 + t.warm * 0.08)), l, l * (1.02 - t.warm * 0.1), 255], i * 4)
      const r = Math.min(255, Math.max(0, t.rough * 255))
      s.rough.set([r, r, r, 255], i * 4)
      if (s.glow) s.glow.set([t.glow * 255, t.glow * 92, t.glow * 18, 255], i * 4)
    }
  }
  const strength = (kind === 'rock' ? 2.6 : kind === 'smooth' ? 2.2 : 4.2) * (size / 256)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (high[y * size + wrap(x - 1, size)] - high[y * size + ((x + 1) % size)]) * strength
      const ny = (high[wrap(y - 1, size) * size + x] - high[((y + 1) % size) * size + x]) * strength
      const l = 127.5 / Math.hypot(nx, ny, 1)
      s.normal.set([127.5 + nx * l, 127.5 + ny * l, 127.5 + l, 255], (y * size + x) * 4)
    }
  }
  return s
}
