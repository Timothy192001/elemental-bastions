// Paints the fortress's surfaces (stone, roof tiles, boards) as tiling pictures: colour with roughness in its alpha, and
// a normal map worked out from the same heights. Pure, so it runs in node and gives the same picture every time.
import type { Masonry, Pattern } from './wallStylePresets.ts'

export interface SurfacePixels { size: number; color: Uint8Array<ArrayBuffer>; normal: Uint8Array<ArrayBuffer> }
export type SurfaceSpec = Pick<Masonry, 'pattern' | 'tones' | 'mortar' | 'rough'> & { readonly id: string }

/** How many metres one picture covers. */
export const TILE_METRES: Readonly<Record<Pattern, number>> = {
  slab: 4, ashlar: 4, marble: 4, rubble: 4, brick: 4, columns: 4, tiles: 2.4, planks: 2.4,
}

/** Grey, so that the roof's own colour tints it. */
export const ROOF_SURFACE: SurfaceSpec = { id: 'roof', pattern: 'tiles', tones: [0xe6e6e6, 0xd2d2d2, 0xbfbfbf, 0xf2f2f2], mortar: 0x565656, rough: 0.7 }
export const WOOD_SURFACE: SurfaceSpec = { id: 'wood', pattern: 'planks', tones: [0xe0dcd6, 0xcac4bc, 0xf0ece6], mortar: 0x3a3430, rough: 0.82 }

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const mod = (a: number, n: number): number => ((a % n) + n) % n
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Value noise that repeats every `px` by `py` cells; u and v are 0-1 across the picture. */
function noise(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px, y = v * py
  const xi = Math.floor(x), yi = Math.floor(y)
  let fx = x - xi, fy = y - yi
  fx = fx * fx * (3 - 2 * fx)
  fy = fy * fy * (3 - 2 * fy)
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py)
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}
const cloudy = (u: number, v: number, f: number, s: number): number =>
  noise(u, v, f, f, s) * 0.55 + noise(u, v, f * 2, f * 2, s + 1) * 0.28 + noise(u, v, f * 4, f * 4, s + 2) * 0.17

/** Which block a point is in, how far it is from the block's edge (m), and where across it (-1 to 1). */
interface Cell { id: number; edge: number; across: number; up: number }
const cell: Cell = { id: 0, edge: 0, across: 0, up: 0 }

/** Rows of blocks: `rows` high, `cols` long, every other row moved along by half a block. */
function coursed(u: number, v: number, rows: number, cols: number, uneven: number, tile: number): Cell {
  const y = v * rows
  const row = Math.floor(y)
  const r = mod(row, rows)
  const x = u * cols + (r % 2) * 0.5 + hash(r, 7, 3) * uneven
  let c = Math.floor(x)
  const wall = (k: number): number => k + (hash(mod(k, cols), r, 11) - 0.5) * uneven
  if (x < wall(c)) c--
  else if (x >= wall(c + 1)) c++
  const x0 = wall(c), x1 = wall(c + 1)
  const fy = y - row
  cell.id = Math.floor(hash(mod(c, cols), r, 5) * 4096)
  cell.edge = Math.min(((x - x0) / cols) * tile, ((x1 - x) / cols) * tile, (fy / rows) * tile, ((1 - fy) / rows) * tile)
  cell.across = ((x - x0) / (x1 - x0)) * 2 - 1
  cell.up = fy
  return cell
}

/** Loose stones: the nearest of one scattered point per square. */
function loose(u: number, v: number, n: number, tile: number): Cell {
  const x = u * n, y = v * n
  const xi = Math.floor(x), yi = Math.floor(y)
  let d1 = 9, d2 = 9, id = 0
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(xi + i, n), cy = mod(yi + j, n)
    const d = Math.hypot(xi + i + 0.15 + hash(cx, cy, 21) * 0.7 - x, (yi + j + 0.15 + hash(cx, cy, 22) * 0.7 - y) * 1.25)
    if (d < d1) { d2 = d1; d1 = d; id = Math.floor(hash(cx, cy, 5) * 4096) } else if (d < d2) d2 = d
  }
  cell.id = id
  cell.edge = ((d2 - d1) * 0.5 * tile) / n
  cell.across = d1
  cell.up = 0.5
  return cell
}

/** What one point looks like: which block colour, how dark, its height (m), how much mortar shows, roughness. */
interface Look { id: number; shade: number; height: number; joint: number; rough: number }
const look: Look = { id: 0, shade: 1, height: 0, joint: 0, rough: 1 }

function block(c: Cell, gap: number, bevel: number, depth: number): void {
  look.id = c.id
  look.joint = 1 - smooth(gap * 0.6, gap * 1.3, c.edge)
  look.height = smooth(gap * 0.7, gap + bevel, c.edge) * depth + ((c.id % 61) / 61) * depth * 0.5 * (1 - look.joint)
}

const PAINT: Readonly<Record<Pattern, (u: number, v: number) => void>> = {
  slab(u, v) {
    const w = (cloudy(u, v, 8, 40) - 0.5) * 0.012
    block(coursed(u + w, v + w * 0.6, 14, 4, 0.5, 4), 0.012, 0.02, 0.03)
    const layers = noise(u, v, 5, 90, 41) * 0.6 + noise(u, v, 11, 180, 42) * 0.4
    look.height += layers * 0.012
    look.shade = 0.78 + 0.34 * layers + (cloudy(u, v, 6, 43) - 0.5) * 0.3
  },
  ashlar(u, v) {
    const w = (cloudy(u, v, 9, 50) - 0.5) * 0.009
    block(coursed(u + w, v + w, 8, 4, 0.4, 4), 0.014, 0.035, 0.035)
    const c = cloudy(u, v, 12, 51)
    const grit = noise(u, v, 210, 210, 52)
    look.height += c * 0.022 + grit * 0.003
    // faint beds, as in sandstone, and the dark and light grains of granite
    look.shade = 0.72 + c * 0.42 + (grit - 0.5) * 0.24 + (noise(u, v, 3, 64, 53) - 0.5) * 0.14
  },
  marble(u, v) {
    block(coursed(u, v, 4, 2, 0, 4), 0.006, 0.012, 0.014)
    const bend = cloudy(u, v, 3, 60) * 2.6
    const vein = Math.abs(noise(u + bend * 0.07, v + bend * 0.05, 4, 6, 61 + (look.id % 5)) - 0.5) * 2
    const thin = Math.abs(noise(u + bend * 0.03, v, 9, 13, 67) - 0.5) * 2
    look.shade = 1.02 - (1 - smooth(0, 0.16, vein)) * 0.36 - (1 - smooth(0, 0.07, thin)) * 0.2 + (cloudy(u, v, 5, 62) - 0.5) * 0.12
    look.rough = 0.85 + 0.3 * noise(u, v, 30, 30, 63)
  },
  rubble(u, v) {
    const w = (cloudy(u, v, 10, 70) - 0.5) * 0.016
    const c = loose(u + w, v + w, 9, 4)
    const dome = 1 - Math.min(1, c.across * 1.25) ** 2
    block(c, 0.022, 0.05, 0.05)
    const grain = cloudy(u, v, 16, 71)
    look.height += dome * 0.05 + grain * 0.012
    look.shade = 0.74 + grain * 0.34 + dome * 0.14
  },
  brick(u, v) {
    const w = (cloudy(u, v, 10, 80) - 0.5) * 0.004
    block(coursed(u + w, v + w, 26, 12, 0.12, 4), 0.01, 0.014, 0.016)
    const c = cloudy(u, v, 24, 81)
    look.height += c * 0.008
    look.shade = 0.76 + c * 0.4 + (noise(u, v, 160, 160, 82) - 0.5) * 0.12
  },
  columns(u, v) {
    const w = (cloudy(u, v, 5, 90) - 0.5) * 0.014
    // rows of blocks turned on end
    const c = coursed(v + w * 0.3, u + w, 8, 2, 0.7, 4)
    const lean = c.up * 2 - 1
    block(c, 0.014, 0.02, 0.03)
    look.height += (1 - lean * lean) * 0.05 + cloudy(u, v, 14, 91) * 0.006
    const glass = smooth(0.52, 0.7, cloudy(u, v, 7, 92))
    look.shade = 0.82 + cloudy(u, v, 9, 93) * 0.4 + glass * 0.12
    look.rough = 1.15 - glass * 0.7
  },
  tiles(u, v) {
    const rows = 10, cols = 8
    let row = Math.floor(v * rows)
    let fy = v * rows - row
    const along = (r: number): number => u * cols + (mod(r, 2) === 1 ? 0.5 : 0)
    let fx = mod(along(row), 1) * 2 - 1
    // below a tile's rounded lip the row underneath shows
    if (fy < 0.34 * fx * fx) {
      row--
      fy++
      fx = mod(along(row), 1) * 2 - 1
    }
    const col = mod(Math.floor(along(row)), cols)
    look.id = Math.floor(hash(col, mod(row, rows), 31) * 4096)
    const lip = fy - 0.34 * fx * fx
    const side = 1 - Math.abs(fx)
    look.joint = fy > 1 ? 1 - smooth(0.02, 0.1, side) : (1 - smooth(0, 0.06, side)) * smooth(0.5, 0.9, fy)
    look.height = (1.4 - fy) * 0.035 + (1 - fx * fx) * 0.012 + cloudy(u, v, 18, 32) * 0.004
    look.shade = 0.72 + 0.3 * smooth(0, 0.5, lip) * (1 - 0.35 * smooth(0.7, 1.2, fy)) + (cloudy(u, v, 10, 33) - 0.5) * 0.36
  },
  planks(u, v) {
    const c = coursed(v, u, 8, 1, 0.6, 2.4)
    block(c, 0.007, 0.01, 0.01)
    const grain = noise(u, v, 90, 5, 34 + (c.id % 7)) * 0.6 + noise(u, v, 170, 9, 35) * 0.4
    look.height += grain * 0.006
    look.shade = 0.68 + grain * 0.44 + (cloudy(u, v, 5, 36) - 0.5) * 0.24
  },
}

const byte = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : v)

export function paintSurface(spec: SurfaceSpec, size: number): SurfacePixels {
  const color = new Uint8Array(size * size * 4)
  const normal = new Uint8Array(size * size * 4)
  const heights = new Float32Array(size * size)
  const paint = PAINT[spec.pattern]
  const { tones, mortar } = spec
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      look.shade = look.rough = 1
      paint((x + 0.5) / size, (y + 0.5) / size)
      heights[i] = look.height
      const tone = tones[look.id % tones.length]
      const k = look.shade * (0.92 + ((look.id >> 4) % 16) * 0.01)
      const j = look.joint
      const o = i * 4
      color[o] = byte((tone >> 16) * k * (1 - j) + (mortar >> 16) * j)
      color[o + 1] = byte(((tone >> 8) & 255) * k * (1 - j) + ((mortar >> 8) & 255) * j)
      color[o + 2] = byte((tone & 255) * k * (1 - j) + (mortar & 255) * j)
      color[o + 3] = byte(255 * Math.max(0.06, spec.rough * look.rough * (1 - j) + j * 0.95))
    }
  }
  // metres of height over metres of ground, both ways
  const run = (TILE_METRES[spec.pattern] / size) * 2
  for (let y = 0, i = 0; y < size; y++) {
    const above = mod(y + 1, size) * size, below = mod(y - 1, size) * size
    for (let x = 0; x < size; x++, i++) {
      const dx = (heights[y * size + mod(x + 1, size)] - heights[y * size + mod(x - 1, size)]) / run
      const dy = (heights[above + x] - heights[below + x]) / run
      const n = 127.5 / Math.hypot(dx, dy, 1)
      const o = i * 4
      normal[o] = 127.5 - dx * n
      normal[o + 1] = 127.5 - dy * n
      normal[o + 2] = 127.5 + n
      normal[o + 3] = 255
    }
  }
  return { size, color, normal }
}
