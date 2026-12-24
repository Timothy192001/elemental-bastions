// The materials everything here is made of, painted in code: colour, height, roughness and metal for each, all tiling.
// They go into two texture arrays, so one material (and one shader) draws every prop of a faction. No Three here.
import { clamp, type FactionId } from '../../core/index.ts'

export type Surface =
  | 'stone' | 'granite' | 'basalt' | 'crystal' | 'water' | 'wood' | 'metal' | 'cloth' | 'rope' | 'coal' | 'leaf'
  /** Relief with the faction's own motif; one tile is one panel. */
  | 'carved'
  /** Cloth printed with the faction's motif; one tile is one hanging. */
  | 'dyed'

export const FACTION_SURFACES: Readonly<Record<FactionId, readonly Surface[]>> = {
  tide: ['stone', 'crystal', 'water', 'wood', 'metal', 'rope', 'cloth', 'carved', 'dyed'],
  stone: ['granite', 'carved', 'wood', 'metal', 'coal', 'leaf', 'rope'],
  flame: ['basalt', 'crystal', 'metal', 'coal', 'wood', 'carved', 'cloth', 'dyed'],
  gale: ['stone', 'carved', 'wood', 'metal', 'cloth', 'dyed', 'rope', 'crystal'],
}

/** Metres one tile covers, for surfaces laid by size. */
export const TILE_M: Readonly<Record<Surface, number>> = {
  stone: 0.9, granite: 0.8, basalt: 0.8, crystal: 0.6, water: 2.4, wood: 0.5, metal: 0.5, cloth: 0.35, rope: 0.12, coal: 0.35, leaf: 1, carved: 1, dyed: 1,
}

interface Texel {
  /** 0..1, as it looks on screen (sRGB). */
  r: number
  g: number
  b: number
  /** Metres, to work the slope out from. */
  h: number
  rough: number
  metal: number
  /** 1 open, 0 deep in a crack. */
  ao: number
}

const fract = (v: number): number => v - Math.floor(v)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const wrap = (i: number, n: number): number => ((i % n) + n) % n

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Value noise that repeats every 1 in u and v, with `nx` by `ny` cells. */
function noise(u: number, v: number, nx: number, ny: number, seed: number): number {
  const x = u * nx, y = v * ny
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const at = (i: number, j: number): number => hash(wrap(ix + i, nx), wrap(iy + j, ny), seed)
  return mix(mix(at(0, 0), at(1, 0), sx), mix(at(0, 1), at(1, 1), sx), sy)
}

function fbm(u: number, v: number, n: number, oct: number, seed: number): number {
  let sum = 0, amp = 0.5, all = 0
  for (let i = 0; i < oct; i++) {
    sum += noise(u, v, n << i, n << i, seed + i * 17) * amp
    all += amp
    amp *= 0.5
  }
  return sum / all
}

/** Distances to the nearest and second nearest of `n` by `n` scattered points, in cells; tiles. */
function cells(u: number, v: number, n: number, seed: number): [near: number, edge: number, id: number] {
  const x = u * n, y = v * n
  const ix = Math.floor(x), iy = Math.floor(y)
  let d1 = 9, d2 = 9, id = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, n), cy = wrap(iy + j, n)
      const d = Math.hypot(ix + i + hash(cx, cy, seed) - x, iy + j + hash(cx, cy, seed + 1) - y)
      if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, seed + 2) } else if (d < d2) d2 = d
    }
  }
  return [d1, d2 - d1, id]
}

const grey = (l: number, h: number, rough: number, metal = 0, ao = 1): Texel => ({ r: l, g: l, b: l, h, rough, metal, ao })

/** How much of a line of half width `w` a distance is on, with soft sides. */
const line = (d: number, w: number, soft = 0.014): number => 1 - smooth(w, w + soft, Math.abs(d))

/** Each faction's motif on a panel, 0..1: what stands proud of a carving, and what is printed on cloth. */
function motif(faction: FactionId, u: number, v: number): number {
  const x = u - 0.5, y = v - 0.5
  if (faction === 'tide') {
    // Rows of curling waves under a ringed drop.
    let k = 0
    for (let i = 0; i < 3; i++) {
      const base = 0.14 + i * 0.13
      k = Math.max(k, line(v - base - Math.abs(Math.sin((u * 3 + i * 0.5) * Math.PI)) * 0.075, 0.016))
    }
    const r = Math.hypot(x, (v - 0.7) * (v > 0.7 ? 0.72 : 1.05))
    return Math.max(k, line(r - 0.155, 0.018), line(r, 0.06))
  }
  if (faction === 'stone') {
    // A squared key pattern round a mountain.
    const m = Math.max(Math.abs(x), Math.abs(y))
    let k = Math.max(line(m - 0.38, 0.018), line(m - 0.27, 0.014) * (Math.abs(x) > 0.08 && Math.abs(y) > 0.08 ? 1 : 0))
    const peak = 0.1 - Math.abs(x) * 1.25
    k = Math.max(k, line(y - peak, 0.022) * (y > -0.15 ? 1 : 0), line(y + 0.15, 0.018) * (Math.abs(x) < 0.2 ? 1 : 0))
    return Math.max(k, line(y - peak + 0.13, 0.015) * (y > -0.15 ? 1 : 0))
  }
  if (faction === 'flame') {
    // Three tongues, one within the other, over a barred foot.
    let k = 0
    for (let i = 0; i < 3; i++) {
      const s = 1 - i * 0.3
      const t = (v - 0.2) / (0.66 * s)
      if (t < 0 || t > 1.03) continue
      const w = 0.27 * s * Math.pow(Math.sin(Math.PI * Math.pow(clamp(t, 0, 1), 0.62)), 0.9)
      const sway = 0.05 * Math.sin(t * 5) * s
      k = Math.max(k, line(Math.abs(x - sway) - w, 0.016))
    }
    return Math.max(k, line(v - 0.13, 0.02) * (Math.abs(x) < 0.34 ? 1 : 0))
  }
  // Two winds curling round each other.
  const r = Math.hypot(x, y), a = Math.atan2(y, x)
  const arm = fract((a / Math.PI) + Math.log(r + 0.03) * 1.05)
  return Math.max(line(arm - 0.5, 0.13, 0.1) * smooth(0.02, 0.06, r) * (1 - smooth(0.31, 0.34, r)), line(r - 0.4, 0.016))
}

function paintTexel(s: Surface, f: FactionId, u: number, v: number): Texel {
  switch (s) {
    case 'stone': {
      const broad = fbm(u, v, 4, 5, 3), fine = noise(u, v, 96, 96, 9)
      const pit = smooth(0.72, 0.86, fbm(u, v, 24, 2, 21))
      // Bedding: faint wavy layers, as in limestone and sandstone.
      const bed = Math.sin((v * 7 + fbm(u, v, 3, 3, 40) * 1.4) * Math.PI * 2) * 0.5 + 0.5
      const l = 0.74 + broad * 0.22 + fine * 0.05 + bed * 0.05 - pit * 0.2
      return grey(l, broad * 0.004 + bed * 0.0008 + fine * 0.0008 - pit * 0.003, 0.86 - bed * 0.06, 0, 1 - pit * 0.45)
    }
    case 'granite': {
      const broad = fbm(u, v, 5, 5, 71)
      const [d, , id] = cells(u, v, 44, 60)
      const speck = id > 0.8 ? 0.11 : id < 0.2 ? -0.15 : 0
      const mica = id > 0.94 && d < 0.3 ? 1 : 0
      // The mason's chisel: short slanting strokes, broken up.
      const stroke = Math.pow(Math.abs(Math.sin((u * 14 + v * 9 + noise(u, v, 6, 6, 5) * 0.7) * Math.PI)), 6) * smooth(0.4, 0.62, noise(u, v, 10, 10, 8))
      return grey(clamp(0.66 + broad * 0.26 + speck * (1 - d * 0.6) - stroke * 0.1, 0, 1), broad * 0.006 + speck * 0.0012 - stroke * 0.0022, 0.84 - mica * 0.5, 0, 1 - stroke * 0.25)
    }
    case 'basalt': {
      const broad = fbm(u, v, 5, 5, 131)
      const [d, , id] = cells(u, v, 26, 133)
      const hole = id > 0.45 ? 1 - smooth(0.12, 0.3, d) : 0
      const [, edge] = cells(u + broad * 0.06, v + broad * 0.05, 4, 137)
      const crack = 1 - smooth(0, 0.05, edge)
      return grey(clamp(0.6 + broad * 0.42 - hole * 0.3 - crack * 0.3, 0, 1), broad * 0.007 - hole * 0.003 - crack * 0.004, 0.72 + hole * 0.2 - broad * 0.16, 0, 1 - Math.max(hole, crack) * 0.6)
    }
    case 'crystal': {
      // Ice and volcanic glass alike: smooth, with shells where it broke and flaws running through it.
      const [d, edge] = cells(u + fbm(u, v, 3, 3, 90) * 0.1, v, 5, 91)
      const shell = Math.sin(d * 24) * 0.5 + 0.5
      const flaw = 1 - smooth(0, 0.035, edge)
      const cloud = fbm(u, v, 4, 4, 99)
      return grey(clamp(0.62 + cloud * 0.3 + flaw * 0.34, 0, 1), shell * 0.0004 + cloud * 0.0022 - flaw * 0.0008, 0.07 + cloud * 0.14 + flaw * 0.3)
    }
    case 'water': {
      // Still, but for the faintest breath of wind; silt shows through here and there.
      const silt = fbm(u, v, 5, 4, 110)
      return grey(0.5 + silt * 0.4, fbm(u, v, 7, 2, 114) * 0.009, 0.03 + silt * 0.05)
    }
    case 'wood': {
      // The grain runs along v; four boards to a tile.
      const board = Math.floor(u * 4)
      const x = fract(u * 4), off = hash(board, 0, 150)
      const seam = 1 - smooth(0, 0.05, Math.min(x, 1 - x))
      const bend = noise(u, v, 8, 3, 152) * 0.7
      const ring = Math.pow(Math.abs(Math.sin((x * 3.2 + bend + off * 5) * Math.PI)), 0.5)
      const fibre = noise(u, v, 120, 6, 155)
      const split = smooth(0.8, 0.9, noise(u, v, 34, 2, 158))
      const l = 0.6 + off * 0.16 + ring * 0.16 + fibre * 0.14 - seam * 0.45 - split * 0.25
      return { r: l, g: l * 0.96, b: l * 0.9, h: ring * 0.0009 + fibre * 0.0008 - seam * 0.004 - split * 0.0018, rough: 0.72 + fibre * 0.16, metal: 0, ao: 1 - Math.max(seam * 0.6, split * 0.35) }
    }
    case 'metal': {
      // Hammered all over, brighter on the high spots, with age in the hollows.
      const [d] = cells(u, v, 9, 170)
      const dent = Math.min(1, d * d * 1.4)
      const old = smooth(0.52, 0.74, fbm(u, v, 6, 5, 175))
      const scratch = smooth(0.86, 0.94, noise(u, v, 5, 110, 178))
      const l = 0.6 + dent * 0.22 + scratch * 0.16
      return { r: mix(l, 0.52, old), g: mix(l, 0.4, old), b: mix(l, 0.31, old), h: dent * 0.0024 + old * 0.0008, rough: mix(0.36 - scratch * 0.1, 0.8, old), metal: mix(0.9, 0.25, old), ao: 0.8 + dent * 0.2 }
    }
    case 'cloth': {
      const a = Math.sin(u * 48 * Math.PI * 2), b = Math.sin(v * 48 * Math.PI * 2)
      const over = a * b > 0 ? Math.abs(a) : Math.abs(b)
      const slub = noise(u, v, 60, 8, 190) * 0.5 + noise(u, v, 8, 60, 191) * 0.5
      return grey(0.72 + over * 0.12 + slub * 0.18, over * 0.0006 + fbm(u, v, 3, 2, 193) * 0.006, 0.78 - over * 0.12, 0, 0.85 + over * 0.15)
    }
    case 'rope': {
      const t = fract(u * 3 + v), k = Math.sin(t * Math.PI)
      const fibre = noise(fract(u * 3 + v), fract(v * 3 - u), 30, 4, 200)
      return grey(0.42 + k * 0.42 + fibre * 0.16, k * 0.012 + fibre * 0.0012, 0.92, 0, 0.35 + k * 0.65)
    }
    case 'coal': {
      const [d, edge, id] = cells(u, v, 6, 210)
      const hot = 1 - smooth(0.02, 0.3, edge)
      const heat = clamp(hot * (0.55 + id * 0.6) + smooth(0.55, 0.85, fbm(u, v, 5, 4, 214)) * 0.4, 0, 1)
      return { r: 0.12 + heat * 0.88, g: 0.1 + heat * heat * 0.75, b: 0.09 + heat * heat * heat * 0.45, h: (1 - d) * 0.02, rough: 0.92, metal: 0, ao: 0.5 + smooth(0, 0.3, edge) * 0.5 }
    }
    case 'leaf': {
      const x = Math.abs(u - 0.5) * 2
      const rib = line(x, 0.04, 0.05), vein = Math.pow(Math.abs(Math.sin((v * 7 - x * 1.4) * Math.PI)), 14)
      return grey(0.66 + noise(u, v, 12, 12, 220) * 0.24 + Math.max(rib, vein * 0.6) * 0.2 - x * 0.1, -Math.max(rib, vein * 0.5) * 0.004 + (1 - x) * 0.004, 0.6)
    }
    case 'carved': {
      const base = paintTexel(f === 'stone' ? 'granite' : f === 'flame' ? 'basalt' : 'stone', f, u, v)
      const m = motif(f, u, v)
      const frame = smooth(0.02, 0.05, Math.min(u, 1 - u, v, 1 - v))
      // The ground is cut back and dirty; the motif and the frame are left standing.
      const up = Math.max(m, 1 - frame)
      const l = mix(0.78, 1.05, up)
      return { r: base.r * l, g: base.g * l, b: base.b * l, h: base.h * 0.6 + up * 0.022, rough: base.rough, metal: 0, ao: mix(0.7, 1, up) * base.ao }
    }
    case 'dyed': {
      const c = paintTexel('cloth', f, fract(u * 3), fract(v * 5))
      // A hanging is twice as long as it is wide: the motif fills a square of it, bands run across the ends.
      const y = (v - 0.3) / 0.5
      const m = y > 0 && y < 1 ? motif(f, u, y) : 0
      const edge = Math.min(u, 1 - u)
      const band = Math.max(line(v - 0.075, 0.018), line(v - 0.15, 0.007), line(v - 0.19, 0.007), line(v - 0.92, 0.012), line(edge - 0.045, 0.008))
      // Dye takes unevenly.
      const k = Math.max(m, band) * (0.86 + noise(u, v, 20, 40, 230) * 0.14)
      const dye = 0.62 + fbm(u, v, 3, 4, 233) * 0.3
      const p = PRINT[f]
      return { r: mix(dye * c.r, p[0] * (0.7 + c.r * 0.3), k), g: mix(dye * c.g, p[1] * (0.7 + c.g * 0.3), k), b: mix(dye * c.b, p[2] * (0.7 + c.b * 0.3), k), h: c.h, rough: c.rough, metal: 0, ao: c.ao }
    }
  }
}

/** The print's colour before the cloth's own colour is laid over it, so it may go past 1. */
const PRINT: Readonly<Record<FactionId, readonly [number, number, number]>> = {
  tide: [2.6, 1.7, 1.15], stone: [1.2, 1.2, 1], flame: [1.25, 2.6, 1.5], gale: [0.62, 0.78, 0.9],
}

export interface SurfaceData {
  size: number
  layers: number
  /** sRGB colour, metal in the last channel. */
  color: Uint8Array
  /** Slope along u and v, roughness, open sky. */
  detail: Uint8Array
}

/** Paint a faction's surfaces, `size` by `size` each. About a tenth of a second at 256, four times that at 512. */
export function paintSurfaces(faction: FactionId, size: number): SurfaceData {
  const list = FACTION_SURFACES[faction]
  const n = size * size
  const color = new Uint8Array(n * 4 * list.length), detail = new Uint8Array(n * 4 * list.length)
  const h = new Float32Array(n)
  const byte = (v: number): number => Math.round(clamp(v, 0, 1) * 255)
  list.forEach((s, layer) => {
    const o = layer * n * 4
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const t = paintTexel(s, faction, (x + 0.5) / size, (y + 0.5) / size)
        // Printed cloth is stored at half brightness (the shader doubles it), so the print can outshine the dye.
        const k = s === 'dyed' ? 0.5 : 1
        h[i] = t.h
        color[o + i * 4] = byte(t.r * k)
        color[o + i * 4 + 1] = byte(t.g * k)
        color[o + i * 4 + 2] = byte(t.b * k)
        color[o + i * 4 + 3] = byte(t.metal)
        detail[o + i * 4 + 2] = byte(t.rough)
        detail[o + i * 4 + 3] = byte(t.ao)
      }
    }
    const step = TILE_M[s] / size
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const sx = (h[y * size + wrap(x + 1, size)] - h[y * size + wrap(x - 1, size)]) / (2 * step)
        const sy = (h[wrap(y + 1, size) * size + x] - h[wrap(y - 1, size) * size + x]) / (2 * step)
        detail[o + i * 4] = byte(0.5 - clamp(sx, -1.6, 1.6) / 3.2)
        detail[o + i * 4 + 1] = byte(0.5 - clamp(sy, -1.6, 1.6) / 3.2)
      }
    }
  })
  return { size, layers: list.length, color, detail }
}
