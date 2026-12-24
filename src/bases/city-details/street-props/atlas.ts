// One painted sheet for every prop: wood, iron, cloth, stone, clay and the rest as tiles of a single atlas, each with
// colour, relief and roughness / metalness. One sheet is one material, so a whole market is one shader program.
// Colours are near neutral: a prop's vertex colours dye them, so all four factions share the same textures.
// `paintAtlas` is pure (typed arrays, no canvas) and gives the same bytes on every device.
import * as THREE from 'three'

export type TileId =
  | 'wood' | 'planks' | 'iron' | 'steel' | 'cloth' | 'stone' | 'clay' | 'wicker' | 'coal' | 'leather'
  | 'rope' | 'paper' | 'end' | 'water' | 'skin' | 'spice' | 'glass' | 'straw'
  | 'mark0' | 'mark1' | 'mark2' | 'mark3'

export interface Tile {
  /** place and size in eighths of the sheet */
  x: number
  y: number
  span: number
  /** metres of prop one tile covers, across and along the grain */
  mu: number
  mv: number
  /** long pieces run their grain (v) along their longest side */
  grain?: boolean
}

export const TILES: Readonly<Record<TileId, Tile>> = {
  wood: { x: 0, y: 0, span: 2, mu: 0.5, mv: 1.4, grain: true },
  planks: { x: 2, y: 0, span: 2, mu: 1, mv: 1.2, grain: true },
  iron: { x: 4, y: 0, span: 2, mu: 0.6, mv: 0.6 },
  steel: { x: 6, y: 0, span: 2, mu: 0.4, mv: 0.9, grain: true },
  cloth: { x: 0, y: 2, span: 2, mu: 0.5, mv: 0.5 },
  stone: { x: 2, y: 2, span: 2, mu: 0.9, mv: 0.9 },
  clay: { x: 4, y: 2, span: 2, mu: 0.6, mv: 0.6 },
  wicker: { x: 6, y: 2, span: 2, mu: 0.42, mv: 0.42 },
  coal: { x: 0, y: 4, span: 2, mu: 0.8, mv: 0.8 },
  leather: { x: 2, y: 4, span: 2, mu: 0.6, mv: 0.6 },
  rope: { x: 4, y: 4, span: 1, mu: 0.12, mv: 0.24, grain: true },
  paper: { x: 5, y: 4, span: 1, mu: 0.4, mv: 0.4 },
  end: { x: 6, y: 4, span: 1, mu: 0.01, mv: 0.01 },
  water: { x: 7, y: 4, span: 1, mu: 1, mv: 1 },
  skin: { x: 4, y: 5, span: 1, mu: 0.3, mv: 0.3 },
  spice: { x: 5, y: 5, span: 1, mu: 0.3, mv: 0.3 },
  glass: { x: 6, y: 5, span: 1, mu: 0.3, mv: 0.3 },
  straw: { x: 7, y: 5, span: 1, mu: 0.4, mv: 0.4 },
  mark0: { x: 0, y: 6, span: 1, mu: 0.01, mv: 0.01 },
  mark1: { x: 1, y: 6, span: 1, mu: 0.01, mv: 0.01 },
  mark2: { x: 2, y: 6, span: 1, mu: 0.01, mv: 0.01 },
  mark3: { x: 3, y: 6, span: 1, mu: 0.01, mv: 0.01 },
}

export const ATLAS = {
  size: 1024,
  phoneSize: 512,
  /** kept clear along a tile's edge, in shares of the sheet, so far-off (mipmapped) props do not pick up neighbours */
  inset: 5 / 1024,
} as const

// ---------- noise ----------

function hash(x: number, y: number, s: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise(x: number, y: number, s: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const fx = x - xi
  const fy = y - yi
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi, s)
  const b = hash(xi + 1, yi, s)
  const c = hash(xi, yi + 1, s)
  const d = hash(xi + 1, yi + 1, s)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x: number, y: number, s: number, oct = 3): number {
  let sum = 0
  let amp = 0.5
  let total = 0
  for (let i = 0; i < oct; i++) {
    sum += noise(x, y, s + i) * amp
    total += amp
    amp *= 0.5
    x *= 2.03
    y *= 2.03
  }
  return sum / total
}

/** Distance to the nearest and second nearest cell point: cracks run where the two are close. */
const cell = { d1: 0, d2: 0, id: 0 }
function cells(x: number, y: number, s: number): void {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  cell.d1 = cell.d2 = 9
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const px = xi + i + hash(xi + i, yi + j, s)
      const py = yi + j + hash(xi + i, yi + j, s + 7)
      const d = Math.hypot(px - x, py - y)
      if (d < cell.d1) {
        cell.d2 = cell.d1
        cell.d1 = d
        cell.id = hash(xi + i, yi + j, s + 3)
      } else if (d < cell.d2) cell.d2 = d
    }
  }
}

const step = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- the tiles ----------

/** What a painter fills in for one spot of its tile. */
interface Spot { r: number; g: number; b: number; h: number; rough: number; metal: number }
type Painter = (u: number, v: number, o: Spot) => void

function grey(o: Spot, k: number, warm = 0): void {
  o.r = k * (1 + warm)
  o.g = k
  o.b = k * (1 - warm)
}

function woodAt(u: number, v: number, o: Spot, s: number): void {
  const wave = fbm(u * 2.2, v * 1.6, s) * 1.6
  const knotX = 0.3 + hash(s, 1, 5) * 0.4
  const knotY = 0.2 + hash(s, 2, 5) * 0.6
  const kd = Math.hypot((u - knotX) * 3.2, (v - knotY) * 1.5)
  const knot = Math.exp(-kd * kd * 22)
  const rings = 0.5 + 0.5 * Math.sin((u * 9 + wave * 3.4 + knot * 5) * 6.283)
  const fibre = noise(u * 90, v * 5, s + 20)
  const crack = step(0.74, 0.8, noise(u * 26, v * 1.7, s + 30)) * step(0.4, 0.7, noise(u * 3, v * 3, s + 31))
  grey(o, (0.7 + rings * 0.12 + fibre * 0.2) * (1 - knot * 0.42) * (1 - crack * 0.5), 0.03)
  o.h = rings * 0.25 + fibre * 0.3 - crack * 0.9 - knot * 0.2
  o.rough = 0.78 - rings * 0.1 + crack * 0.15
}

/** The strokes of the four painted boards: numbers of a made-up market script (x0, y0, x1, y1). */
const STROKES: readonly (readonly number[])[][] = [
  [[0.25, 0.25, 0.25, 0.55], [0.35, 0.25, 0.35, 0.55], [0.45, 0.25, 0.45, 0.55], [0.2, 0.5, 0.52, 0.3], [0.62, 0.3, 0.8, 0.3], [0.71, 0.3, 0.71, 0.56], [0.2, 0.72, 0.8, 0.72]],
  [[0.22, 0.3, 0.42, 0.24], [0.42, 0.24, 0.42, 0.54], [0.22, 0.54, 0.5, 0.54], [0.62, 0.26, 0.76, 0.4], [0.76, 0.4, 0.62, 0.54], [0.24, 0.7, 0.44, 0.7], [0.54, 0.7, 0.76, 0.7]],
  [[0.24, 0.24, 0.24, 0.56], [0.24, 0.4, 0.44, 0.24], [0.24, 0.4, 0.44, 0.56], [0.58, 0.24, 0.58, 0.56], [0.68, 0.24, 0.68, 0.56], [0.78, 0.24, 0.78, 0.56], [0.24, 0.74, 0.6, 0.74]],
  [[0.2, 0.42, 0.34, 0.26], [0.34, 0.26, 0.48, 0.42], [0.34, 0.26, 0.34, 0.58], [0.6, 0.28, 0.8, 0.28], [0.6, 0.42, 0.8, 0.42], [0.6, 0.56, 0.72, 0.56], [0.3, 0.74, 0.7, 0.74]],
]

function markAt(n: number): Painter {
  return (u, v, o) => {
    woodAt(v * 0.6, u, o, 60 + n)
    const y = 1 - v
    let d = 9
    for (const [ax, ay, bx, by] of STROKES[n]) {
      const dx = bx - ax
      const dy = by - ay
      const t = Math.max(0, Math.min(1, ((u - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
      d = Math.min(d, Math.hypot(u - ax - dx * t, y - ay - dy * t))
    }
    const edge = Math.min(u, v, 1 - u, 1 - v)
    const ink = Math.max(1 - step(0.018, 0.034, d + (noise(u * 30, v * 30, 9) - 0.5) * 0.012), step(0.05, 0.06, edge) * (1 - step(0.075, 0.085, edge)) * 0.8)
    const wear = 0.65 + 0.35 * step(0.25, 0.5, noise(u * 14, v * 14, 80 + n))
    const k = ink * wear
    grey(o, (0.55 + o.g * 0.48) * (1 - k * 0.88), 0.04 * (1 - k))
    o.h *= 0.4
    o.h -= k * 0.35
  }
}

const PAINTERS: Readonly<Record<TileId, Painter>> = {
  wood: (u, v, o) => woodAt(u, v, o, 1),
  planks: (u, v, o) => {
    const n = 5
    const i = Math.floor(u * n)
    const f = u * n - i
    woodAt(f * 0.4 + hash(i, 1, 2) * 0.5, v * 0.8 + hash(i, 2, 2) * 0.2, o, 10 + i)
    const seam = Math.min(f, 1 - f)
    const gap = 1 - step(0.02, 0.07, seam)
    const nail = Math.min(Math.hypot((f - 0.5) * 0.2, v - 0.06), Math.hypot((f - 0.5) * 0.2, v - 0.94))
    const head = 1 - step(0.009, 0.014, nail)
    const k = (0.84 + hash(i, 3, 2) * 0.2) * (1 - gap * 0.75)
    o.r *= k * (1 - head * 0.6)
    o.g *= k * (1 - head * 0.6)
    o.b *= k * (1 - head * 0.55)
    o.h += head * 0.7 - gap * 2.2
  },
  iron: (u, v, o) => {
    cells(u * 13, v * 13, 4)
    const dent = 1 - Math.min(1, cell.d1 * 1.25)
    const rust = step(0.55, 0.78, fbm(u * 6, v * 6, 40, 4))
    grey(o, 0.72 + dent * 0.12 + noise(u * 60, v * 60, 41) * 0.12)
    o.r *= 1 + rust * 0.35
    o.b *= 1 - rust * 0.4
    o.g *= 1 - rust * 0.1
    o.h = -dent * 0.3 + rust * noise(u * 70, v * 70, 42) * 0.4
    o.rough = 0.46 + rust * 0.42 - dent * 0.08
    o.metal = 0.9 - rust * 0.7
  },
  steel: (u, v, o) => {
    const brush = noise(u * 110, v * 3, 50)
    const nick = step(0.8, 0.86, noise(u * 20, v * 24, 51))
    grey(o, 0.86 + brush * 0.12 - nick * 0.2)
    o.h = brush * 0.12 - nick * 0.5
    o.rough = 0.26 + brush * 0.12 + nick * 0.2
    o.metal = 1
  },
  cloth: (u, v, o) => {
    const n = 64
    const a = u * n
    const b = v * n
    const over = (Math.floor(a) + Math.floor(b)) % 2 === 0
    const fa = Math.sin((a % 1) * Math.PI)
    const fb = Math.sin((b % 1) * Math.PI)
    const thread = over ? fa * (0.75 + 0.25 * fb) : fb * (0.75 + 0.25 * fa)
    const slub = noise(u * 5, v * 46, 55) * 0.5 + noise(u * 46, v * 5, 56) * 0.5
    grey(o, 0.76 + thread * 0.09 + slub * 0.16)
    o.h = thread * 0.26 + slub * 0.3
    o.rough = 0.93
  },
  stone: (u, v, o) => {
    const big = fbm(u * 5, v * 5, 70, 4)
    const grit = noise(u * 74, v * 74, 71)
    const pit = step(0.68, 0.8, noise(u * 26, v * 26, 72))
    cells(u * 2.6 + big * 0.7, v * 2.6, 73)
    const vein = 1 - step(0, 0.035, cell.d2 - cell.d1)
    grey(o, 0.62 + big * 0.36 + grit * 0.1 - pit * 0.2 - vein * 0.1, 0.012)
    o.h = big * 2 + grit * 0.4 - pit * 0.6 - vein * 0.35
    o.rough = 0.86 + grit * 0.1
  },
  clay: (u, v, o) => {
    const ring = Math.sin(v * 118 + noise(u * 3, v * 9, 75) * 5) * 0.5 + 0.5
    const fire = fbm(u * 3, v * 3, 76)
    const speck = step(0.8, 0.88, noise(u * 60, v * 60, 77))
    grey(o, 0.7 + fire * 0.32 - speck * 0.22 + ring * 0.04, 0.02)
    o.h = ring * 0.16 + noise(u * 40, v * 40, 78) * 0.15 - speck * 0.2
    o.rough = 0.62 + fire * 0.2
  },
  wicker: (u, v, o) => {
    const n = 12
    const a = u * n
    const b = v * n
    const over = (Math.floor(a) + Math.floor(b)) % 2 === 0
    const strand = Math.sin(((b * 2) % 1) * Math.PI)
    const bow = Math.sin((a % 1) * Math.PI)
    const post = Math.sin((a % 1) * Math.PI)
    const h = over ? strand * (0.35 + bow * 0.65) : strand * 0.35 + post * 0.25
    grey(o, 0.4 + h * 0.55 + noise(u * 60, v * 60, 79) * 0.1, 0.03)
    o.h = h * 2
    o.rough = 0.8
  },
  coal: (u, v, o) => {
    cells(u * 13, v * 13, 90)
    const gap = 1 - step(0.02, 0.24, cell.d2 - cell.d1)
    const hot = gap * (0.2 + 0.6 * step(0.35, 0.65, fbm(u * 4, v * 4, 91))) + (cell.id > 0.8 ? 0.22 : 0)
    const crust = noise(u * 60, v * 60, 92) * 0.06
    o.r = 0.05 + crust + hot * 0.95
    o.g = 0.045 + crust + hot * hot * 0.52
    o.b = 0.05 + crust + hot * hot * hot * 0.2
    o.h = (1 - cell.d1) * 1.8 - gap
    o.rough = 0.8
  },
  leather: (u, v, o) => {
    cells(u * 24, v * 24, 95)
    const crease = 1 - step(0, 0.12, cell.d2 - cell.d1)
    const worn = fbm(u * 4, v * 4, 96)
    grey(o, 0.62 + worn * 0.4 - crease * 0.14, 0.02)
    o.h = -crease * 0.6 + worn * 0.4
    o.rough = 0.7 - worn * 0.2
  },
  rope: (u, v, o) => {
    const t = (u * 2 + v * 4) % 1
    const lay = Math.sin(t * Math.PI)
    const hair = noise(u * 30 + v * 60, v * 30, 97)
    grey(o, 0.45 + lay * 0.42 + hair * 0.14, 0.02)
    o.h = lay * 2.2 + hair * 0.3
    o.rough = 0.95
  },
  paper: (u, v, o) => {
    const age = fbm(u * 4, v * 4, 98)
    const fibre = noise(u * 50, v * 12, 99)
    grey(o, 0.78 + age * 0.18 + fibre * 0.06, 0.05)
    o.h = fibre * 0.2 + age * 0.3
    o.rough = 0.9
  },
  end: (u, v, o) => {
    const d = Math.hypot(u - 0.46, v - 0.53)
    const a = Math.atan2(v - 0.53, u - 0.46)
    const ring = 0.5 + 0.5 * Math.sin((d * 12 + fbm(u * 3, v * 3, 100) * 1.4) * 6.283)
    const split = (1 - step(0, 0.05, Math.abs(Math.sin(a * 2.5 + 0.7)) - (0.04 + 0.05 * noise(d * 20, 1, 101)))) * step(0.12, 0.2, d)
    grey(o, 0.62 + ring * 0.24 - split * 0.35, 0.04)
    o.h = ring * 0.4 - split * 1.2
    o.rough = 0.88
  },
  water: (u, v, o) => {
    const w = fbm(u * 5, v * 5, 102)
    grey(o, 0.7 + w * 0.3)
    o.h = w * 1.6
    o.rough = 0.06
  },
  skin: (u, v, o) => {
    const speck = step(0.7, 0.8, noise(u * 40, v * 40, 103))
    grey(o, 0.76 + fbm(u * 3, v * 3, 104) * 0.3 + speck * 0.06)
    o.h = noise(u * 34, v * 34, 105) * 0.2
    o.rough = 0.38
  },
  spice: (u, v, o) => {
    const g = noise(u * 60, v * 60, 106)
    grey(o, 0.68 + g * 0.36)
    o.h = g * 1 + fbm(u * 6, v * 6, 107)
    o.rough = 1
  },
  glass: (u, v, o) => {
    const mid = 1 - Math.min(1, Math.hypot(u - 0.5, v - 0.42) * 1.25)
    grey(o, 0.66 + mid * 0.34)
    o.h = fbm(u * 6, v * 6, 108) * 0.5
    o.rough = 0.22
  },
  straw: (u, v, o) => {
    const s = Math.max(noise(u * 60, v * 5, 109), noise(u * 5 + v * 30, v * 34 - u * 34, 110))
    grey(o, 0.42 + s * 0.56, 0.05)
    o.h = s * 1.8
    o.rough = 0.95
  },
  mark0: markAt(0),
  mark1: markAt(1),
  mark2: markAt(2),
  mark3: markAt(3),
}

/** How tall a tile's relief is, in texels of the full-size sheet. */
const RELIEF = 1.5

export interface AtlasPixels {
  size: number
  /** sRGB colour */
  color: Uint8Array<ArrayBuffer>
  normal: Uint8Array<ArrayBuffer>
  /** red: hollows (occlusion), green: roughness, blue: metalness, as three.js reads them */
  surface: Uint8Array<ArrayBuffer>
}

export function paintAtlas(size: number = ATLAS.size): AtlasPixels {
  if (size < 64 || (size & (size - 1)) !== 0) throw new Error('the atlas size is a power of two, 64 or more')
  const color = new Uint8Array(size * size * 4).fill(255)
  const normal = new Uint8Array(size * size * 4).fill(255)
  const surface = new Uint8Array(size * size * 4).fill(255)
  const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)))
  const eighth = size / 8
  const o: Spot = { r: 1, g: 1, b: 1, h: 0, rough: 0.8, metal: 0 }
  for (const id of Object.keys(TILES) as TileId[]) {
    const t = TILES[id]
    const n = t.span * eighth
    const x0 = t.x * eighth
    const y0 = t.y * eighth
    const paint = PAINTERS[id]
    const high = new Float32Array(n * n)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        o.metal = 0
        o.rough = 0.8
        o.h = 0
        paint((i + 0.5) / n, (j + 0.5) / n, o)
        high[j * n + i] = o.h
        const p = ((y0 + j) * size + x0 + i) * 4
        color[p] = byte(o.r)
        color[p + 1] = byte(o.g)
        color[p + 2] = byte(o.b)
        surface[p + 1] = byte(o.rough)
        surface[p + 2] = byte(o.metal)
      }
    }
    const k = RELIEF * (size / ATLAS.size)
    const at = (i: number, j: number): number => high[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const dx = (at(i + 1, j) - at(i - 1, j)) * k
        const dy = (at(i, j + 1) - at(i, j - 1)) * k
        const l = 1 / Math.hypot(dx, dy, 1)
        const p = ((y0 + j) * size + x0 + i) * 4
        normal[p] = byte(0.5 - dx * l * 0.5)
        normal[p + 1] = byte(0.5 - dy * l * 0.5)
        normal[p + 2] = byte(0.5 + l * 0.5)
        const round = (at(i + 2, j) + at(i - 2, j) + at(i, j + 2) + at(i, j - 2)) / 4
        surface[p] = byte(1 - Math.max(0, round - at(i, j)) * 0.5)
      }
    }
  }
  return { size, color, normal, surface }
}

export interface AtlasTextures {
  color: THREE.DataTexture
  normal: THREE.DataTexture
  surface: THREE.DataTexture
}

function texture(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

// One sheet per size, shared by every library that is alive.
const sheets = new Map<number, { textures: AtlasTextures; users: number }>()

export function takeAtlas(size: number): AtlasTextures {
  let s = sheets.get(size)
  if (!s) {
    const p = paintAtlas(size)
    s = { textures: { color: texture(p.color, size, true), normal: texture(p.normal, size, false), surface: texture(p.surface, size, false) }, users: 0 }
    sheets.set(size, s)
  }
  s.users++
  return s.textures
}

export function giveAtlas(size: number): void {
  const s = sheets.get(size)
  if (!s || --s.users > 0) return
  sheets.delete(size)
  s.textures.color.dispose()
  s.textures.normal.dispose()
  s.textures.surface.dispose()
}
