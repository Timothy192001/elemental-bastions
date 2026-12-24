// The fortress surfaces, painted in code: albedo, normal and roughness for masonry, cut stone, timber, iron and
// roof tiles. Bytes only (no canvas), so they come out the same everywhere, in a worker or in node. All of them tile.
import { makeRng, type Rng } from '../../core/index.ts'
import type { FortressTheme } from './themes.ts'

export interface SurfaceMaps {
  size: number
  /** RGBA, sRGB. */
  albedo: Uint8Array<ArrayBuffer>
  /** RGBA, tangent space. */
  normal: Uint8Array<ArrayBuffer>
  /** RGBA; roughness in green, metalness in blue, as three.js reads them. */
  rough: Uint8Array<ArrayBuffer>
}

/** Metres of wall one repeat of each surface covers. */
export const TILE = { masonry: 4, dressed: 1.6, cap: 1.6, timber: 1.2, iron: 0.8, roof: 2.4, cloth: 0.9 } as const

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Value noise in 0..1 over the unit square that repeats at its edges, `cells` to a side. */
function noise(rnd: Rng, cells: number): (u: number, v: number) => number {
  const grid = Float32Array.from({ length: cells * cells }, () => rnd())
  return (u, v) => {
    const x = (u - Math.floor(u)) * cells
    const y = (v - Math.floor(v)) * cells
    const x0 = Math.floor(x) % cells
    const y0 = Math.floor(y) % cells
    const x1 = (x0 + 1) % cells
    const y1 = (y0 + 1) % cells
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    return mix(mix(grid[y0 * cells + x0], grid[y0 * cells + x1], sx), mix(grid[y1 * cells + x0], grid[y1 * cells + x1], sx), sy)
  }
}

interface Texel {
  /** Height in metres (only its slope shows). */
  h: number
  r: number
  g: number
  b: number
  rough: number
}

const channels = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

function paint(size: number, metres: number, metal: number, at: (u: number, v: number, out: Texel) => void): SurfaceMaps {
  const n = size * size
  const albedo = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const rough = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  const t: Texel = { h: 0, r: 0, g: 0, b: 0, rough: 1 }
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      at((x + 0.5) / size, (y + 0.5) / size, t)
      height[i] = t.h
      albedo[i * 4] = byte(t.r)
      albedo[i * 4 + 1] = byte(t.g)
      albedo[i * 4 + 2] = byte(t.b)
      albedo[i * 4 + 3] = 255
      rough[i * 4] = 255
      rough[i * 4 + 1] = byte(t.rough * 255)
      rough[i * 4 + 2] = byte(metal * 255)
      rough[i * 4 + 3] = 255
    }
  }
  const step = (2 * metres) / size
  for (let y = 0; y < size; y++) {
    const up = ((y + 1) % size) * size
    const down = ((y + size - 1) % size) * size
    for (let x = 0; x < size; x++) {
      const dx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]) / step
      const dy = (height[up + x] - height[down + x]) / step
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const i = (y * size + x) * 4
      normal[i] = byte((-dx * l * 0.5 + 0.5) * 255)
      normal[i + 1] = byte((-dy * l * 0.5 + 0.5) * 255)
      normal[i + 2] = byte((l * 0.5 + 0.5) * 255)
      normal[i + 3] = 255
    }
  }
  return { size, albedo, normal, rough }
}

/** Cuts 0..1 into about `n` uneven lengths; returns where each begins, shifted by `shift`. */
function cuts(rnd: Rng, n: number, uneven: number): { at: number[]; shift: number } {
  const w = Array.from({ length: n }, () => 1 + (rnd() - 0.5) * 2 * uneven)
  const total = w.reduce((a, b) => a + b, 0)
  const at = [0]
  for (const v of w) at.push(at[at.length - 1] + v / total)
  at[n] = 1
  return { at, shift: rnd() }
}

interface Cell {
  /** Which block, and how far (m) this point is from its nearest side and bed joint. */
  id: number
  side: number
  bed: number
}

/** Rows of blocks. `swap` turns the rows upright. */
function blocks(rnd: Rng, rows: number, perRow: number, uneven: number, metres: number): (u: number, v: number, out: Cell) => void {
  const layout = Array.from({ length: rows }, () => cuts(rnd, perRow, uneven))
  const beds = cuts(rnd, rows, uneven * 0.35).at
  return (u, v, out) => {
    const vv = v - Math.floor(v)
    let row = 0
    while (row < rows - 1 && vv >= beds[row + 1]) row++
    const { at, shift } = layout[row]
    const w = u + shift
    const uu = w - Math.floor(w)
    let k = 0
    while (k < perRow - 1 && uu >= at[k + 1]) k++
    out.id = row * perRow + k
    out.side = Math.min(uu - at[k], at[k + 1] - uu) * metres
    out.bed = Math.min(vv - beds[row], beds[row + 1] - vv) * metres
  }
}

function masonry(theme: FortressTheme, seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const M = TILE.masonry
  const broad = noise(rnd, 5)
  const mid = noise(rnd, 23)
  const fine = noise(rnd, 90)
  const grit = noise(rnd, 211)
  const wall = channels(theme.wall)
  const joint = channels(theme.joint)
  const cell: Cell = { id: 0, side: 0, bed: 0 }
  const kind = theme.masonry
  const upright = kind === 'columns'
  const rows = kind === 'columns' ? 11 : kind === 'fine' ? 12 : 8
  const perRow = kind === 'columns' ? 4 : kind === 'fine' ? 5 : 6
  const lay = blocks(rnd, rows, perRow, kind === 'fine' ? 0.12 : 0.34, M)
  const shade = Array.from({ length: rows * perRow }, () => rnd())
  const warm = Array.from({ length: rows * perRow }, () => rnd() - 0.5)
  const lean = Array.from({ length: rows * perRow * 2 }, () => rnd() - 0.5)
  const jointW = kind === 'fine' ? 0.007 : 0.014
  const round = kind === 'fine' ? 0.014 : 0.04
  return paint(size, M, 0, (u, v, out) => {
    const f = fine(u, v)
    const m = mid(u, v)
    const b = broad(u, v)
    const g = grit(u, v)
    // worn edges wander a little, so no joint is a ruled line
    const wander = (m - 0.5) * (kind === 'fine' ? 0.006 : 0.03) + (f - 0.5) * 0.012
    if (upright) lay(v, u, cell)
    else lay(u, v, cell)
    const d = Math.min(cell.side, cell.bed) + wander
    const face = smooth(jointW * 0.4, jointW + round, d)
    const s = shade[cell.id]
    let h = face * 0.022 + (s - 0.5) * 0.008 * face
    h += (lean[cell.id * 2] * cell.side + lean[cell.id * 2 + 1] * cell.bed) * 0.05 * face
    h += (m - 0.5) * 0.012 + (f - 0.5) * 0.006 + (g - 0.5) * 0.0025
    let k = 0.84 + s * 0.26 + (m - 0.5) * 0.16 + (f - 0.5) * 0.14 + (g - 0.5) * 0.1
    let into = 1 - smooth(0, jointW + round * 0.45, d)
    let rough = theme.wallRoughness + (f - 0.5) * 0.12 - s * 0.05
    const w = warm[cell.id] * 16
    if (upright) {
      // each column is rounded across, with chatter marks down it
      h += Math.sqrt(Math.max(0, Math.min(cell.bed, 0.14))) * 0.11
      k *= 0.9 + 0.14 * smooth(0, 0.14, cell.bed)
      rough -= smooth(0.55, 0.8, b) * 0.14
    } else if (kind === 'render') {
      // lime render: smooth, hairline cracked, fallen away in places to the stone under it
      const bare = smooth(0.7, 0.78, b * 0.75 + m * 0.25 + (f - 0.5) * 0.08)
      const crack = 1 - smooth(0.0, 0.014, Math.abs(m - 0.5) + Math.max(0, 0.6 - b) * 0.4)
      const lip = smooth(0.66, 0.7, b * 0.75 + m * 0.25) * (1 - bare)
      h = mix(0.034 + (m - 0.5) * 0.012 + (f - 0.5) * 0.004 - crack * 0.008, h, bare)
      k = mix(0.97 + (b - 0.5) * 0.14 + (f - 0.5) * 0.06 - crack * 0.2 - lip * 0.06, k * 0.8, bare)
      into = into * bare
    } else if (kind === 'fine') {
      // pale veins and a wetter sheen low in the stone
      const vein = 1 - smooth(0, 0.03, Math.abs(m * 0.6 + b * 0.4 - 0.5))
      k += vein * 0.07
      rough -= vein * 0.12
    }
    // what grows or settles: stronger where the broad noise is high
    const settle = Math.min(1, into * 0.9 + smooth(0.62, 0.86, b) * smooth(0.45, 0.75, f) * (kind === 'ashlar' ? 0.55 : 0.2))
    out.h = h
    out.r = mix((wall[0] + w) * k, joint[0] * (0.7 + f * 0.5), settle)
    out.g = mix((wall[1] + w * 0.4) * k, joint[1] * (0.7 + f * 0.5), settle)
    out.b = mix((wall[2] - w * 0.6) * k, joint[2] * (0.7 + f * 0.5), settle)
    out.rough = Math.min(1, rough + settle * 0.1)
  })
}

/** Cut stone: tooled across, pitted, no joints. */
function dressed(color: number, roughness: number, polished: boolean, seed: number, size: number, metres: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const c = channels(color)
  const a = noise(rnd, 6)
  const b = noise(rnd, 31)
  const g = noise(rnd, 101)
  return paint(size, metres, 0, (u, v, out) => {
    const n = a(u, v)
    const f = b(u, v)
    const p = g(u, v)
    const tool = polished ? 0 : Math.sin((u + v) * Math.PI * 2 * 26 + f * 5) * smooth(0.3, 0.6, n)
    const pit = smooth(0.8, 0.92, p)
    out.h = (n - 0.5) * 0.012 + (f - 0.5) * 0.006 + tool * 0.0007 - pit * 0.003
    const k = 0.9 + (n - 0.5) * 0.24 + (f - 0.5) * 0.16 + (p - 0.5) * 0.09 + tool * 0.02 - pit * 0.1
    out.r = c[0] * k + (n - 0.5) * 10
    out.g = c[1] * k
    out.b = c[2] * k - (n - 0.5) * 10
    out.rough = roughness + (f - 0.5) * 0.18 + pit * 0.1
  })
}

/** Weathered boards; the grain runs along v. */
function timber(color: number, seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const c = channels(color)
  const wide = noise(rnd, 4)
  const strands = Float32Array.from({ length: 96 }, () => rnd())
  const f = noise(rnd, 60)
  return paint(size, TILE.timber, 0, (u, v, out) => {
    const w = u * 96 + (wide(u, v) - 0.5) * 9 + Math.sin(v * Math.PI * 2) * 0.8
    const i = Math.floor(w)
    const t = w - i
    const s = mix(strands[((i % 96) + 96) % 96], strands[(((i + 1) % 96) + 96) % 96], t * t * (3 - 2 * t))
    const n = f(u, v)
    const split = smooth(0.86, 0.97, s)
    out.h = s * -0.003 - split * 0.004 + (n - 0.5) * 0.001
    const k = 1.08 - s * 0.42 - split * 0.25 + (n - 0.5) * 0.14 + (wide(v, u) - 0.5) * 0.2
    const grey = smooth(0.5, 0.9, wide(u + 0.3, v)) * 0.25
    const mean = (c[0] + c[1] + c[2]) / 3
    out.r = mix(c[0], mean, grey) * k
    out.g = mix(c[1], mean, grey) * k
    out.b = mix(c[2], mean, grey) * k
    out.rough = 0.78 + s * 0.16
  })
}

/** Hammered iron, rust in the low places. */
function iron(color: number, seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const c = channels(color)
  const a = noise(rnd, 14)
  const b = noise(rnd, 5)
  const g = noise(rnd, 70)
  return paint(size, TILE.iron, 0.7, (u, v, out) => {
    const n = a(u, v)
    const p = g(u, v)
    const rust = smooth(0.58, 0.82, b(u, v) * 0.7 + p * 0.3) * 0.7
    out.h = (n - 0.5) * 0.004 + (p - 0.5) * 0.0006
    const k = 0.9 + (n - 0.5) * 0.3 + (p - 0.5) * 0.14
    out.r = mix(c[0] * k, 104 * k, rust)
    out.g = mix(c[1] * k, 62 * k, rust)
    out.b = mix(c[2] * k, 40 * k, rust)
    out.rough = 0.46 + (n - 0.5) * 0.2 + rust * 0.4
  })
}

/** Lapped tiles, each course resting on the one below; v climbs the roof. */
function roofTiles(theme: FortressTheme, seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const c = channels(theme.roof)
  const rows = 10
  const per = 10
  const tone = Array.from({ length: rows * per }, () => rnd())
  const n = noise(rnd, 40)
  const b = noise(rnd, 5)
  const pan = theme.roofShape === 'cone' || theme.roofShape === 'swept'
  const scale = theme.roofShape === 'spire'
  return paint(size, TILE.roof, 0, (u, v, out) => {
    const f = n(u, v)
    // where the tile's lower edge hangs: rounded for scales, straight for slates
    let row = Math.floor(v * rows)
    let up = v * rows - row
    let x = u * per + (pan ? 0 : (row % 2) * 0.5)
    let across = x - Math.floor(x) - 0.5
    const edge = scale ? 0.42 * (1 - Math.sqrt(Math.max(0, 1 - 4 * across * across))) : (f - 0.5) * 0.08
    if (up < edge) {
      row = (row + rows - 1) % rows
      up += 1
      x = u * per + (pan ? 0 : (row % 2) * 0.5)
      across = x - Math.floor(x) - 0.5
    }
    row = ((row % rows) + rows) % rows
    const t = tone[row * per + (((Math.floor(x) % per) + per) % per)]
    const gap = smooth(0.41, 0.49, Math.abs(across))
    out.h = (1 - Math.min(1, up)) * 0.028 + (pan ? Math.cos(across * Math.PI * 2) * 0.016 : -gap * 0.012) + (f - 0.5) * 0.003 + t * 0.004
    const lichen = smooth(0.62, 0.85, b(u, v) * 0.7 + f * 0.3) * 0.35
    const k = (0.76 + t * 0.4 + (f - 0.5) * 0.16) * (1 - gap * 0.4) * (0.72 + 0.28 * smooth(1.05, 0.7, up))
    out.r = mix(c[0] * k, 132, lichen * 0.5)
    out.g = mix(c[1] * k, 134, lichen * 0.5)
    out.b = mix(c[2] * k, 108, lichen * 0.5)
    out.rough = (scale ? 0.4 : 0.7) + (f - 0.5) * 0.2 + lichen * 0.3
  })
}

/** Heavy linen, near white: the cloth's own colour comes from the vertices. */
function linen(seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(seed)
  const slub = noise(rnd, 48)
  const stain = noise(rnd, 4)
  return paint(size, TILE.cloth, 0, (u, v, out) => {
    const over = Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64)
    const s = slub(u, v * 0.25 + u) - 0.5
    out.h = over * 0.0012 + s * 0.0016
    const k = 0.86 + over * 0.05 + s * 0.12 + (stain(u, v) - 0.5) * 0.3
    out.r = 255 * k
    out.g = 252 * k
    out.b = 245 * k
    out.rough = 0.9 + s * 0.1
  })
}

/** A sheet of flame with soft torn edges, clear round them: RGBA, v = 0 at the coals. It does not tile. */
export function paintFlame(theme: FortressTheme, seed: number, size = 128): Uint8Array<ArrayBuffer> {
  const rnd = makeRng(seed)
  const broad = noise(rnd, 5)
  const fine = noise(rnd, 13)
  const [heart, body, tip] = theme.fire.map(channels)
  const out = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      // the higher, the more the air pulls it about
      const pull = (broad(u * 0.8, v * 0.7) - 0.5) * 0.7 * v + (fine(u, v * 0.6) - 0.5) * 0.24 * (0.2 + v)
      const across = Math.abs((u - 0.5) * 2 + pull)
      const wide = 0.74 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.24 + v * 0.8)), 0.8)
      const lick = 0.55 + 0.75 * fine(u * 1.4 + 0.3, v * 0.35)
      const inside = (wide * (1 - v * (1 - lick) * 0.9) - across) / 0.5
      const heat = smooth(0, 1, inside) * (1 - v * 0.62)
      const a = smooth(0, 0.34, inside) * smooth(0, 0.05, v) * (1 - smooth(0.72, 1, v))
      const hot = smooth(0.3, 0.62, heat)
      const mid = smooth(0.02, 0.32, heat)
      const i = (y * size + x) * 4
      for (let c = 0; c < 3; c++) out[i + c] = Math.round(mix(mix(tip[c], body[c], mid), heart[c], hot))
      out[i + 3] = Math.round(a * 235)
    }
  }
  return out
}

export type SurfaceId = keyof typeof TILE

export const SURFACES: readonly SurfaceId[] = ['masonry', 'dressed', 'cap', 'timber', 'iron', 'roof', 'cloth']

/** One surface of a theme. `size` is the masonry's; the others are half that, which is as sharp on their smaller tiles. */
export function paintSurface(id: SurfaceId, theme: FortressTheme, seed: number, size = 512): SurfaceMaps {
  const half = Math.max(32, size / 2)
  switch (id) {
    case 'masonry':
      return masonry(theme, seed + 11, size)
    case 'dressed':
      return dressed(theme.dressed, theme.wallRoughness, theme.masonry === 'fine', seed + 23, half, TILE.dressed)
    case 'cap':
      return dressed(theme.cap, theme.capRoughness, theme.capRoughness < 0.4, seed + 37, half, TILE.cap)
    case 'timber':
      return timber(theme.timber, seed + 41, half)
    case 'iron':
      return iron(theme.iron, seed + 53, half)
    case 'roof':
      return roofTiles(theme, seed + 67, size)
    case 'cloth':
      return linen(seed + 71, half)
  }
}
