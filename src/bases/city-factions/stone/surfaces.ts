// The city's surfaces, painted pixel by pixel into plain arrays: colour (its alpha is how high the pixel lies, which is
// how moss finds the joints), normals taken from the same height, and occlusion / roughness / metalness. All of them
// tile. Pure: no DOM, no Three.
import { clamp, makeRng } from '../../core/index.ts'

export const SURFACES = ['granite', 'monolith', 'sandstone', 'carved', 'paving', 'soil', 'clay', 'oak', 'bronze', 'leaves', 'moss'] as const
export type SurfaceId = (typeof SURFACES)[number]

/** Metres one tile covers. */
export const TILE: Readonly<Record<SurfaceId, number>> = {
  granite: 3.6,
  monolith: 2.6,
  sandstone: 3.2,
  carved: 0.8,
  paving: 4.8,
  soil: 2,
  clay: 2.4,
  oak: 1.2,
  bronze: 0.7,
  leaves: 1,
  moss: 1,
}

export interface PaintedSurface {
  size: number
  /** sRGB, alpha = height 0..1 (for `leaves`: cover). */
  color: Uint8Array
  normal: Uint8Array
  /** Red occlusion, green roughness, blue metalness. */
  orm: Uint8Array
  /** The average colour, linear: what a tint is divided by, so that the tint is what shows. */
  mean: [number, number, number]
}

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const fract = (v: number): number => v - Math.floor(v)

type Field = (u: number, v: number) => number

/** Smooth noise 0..1 that repeats every tile, `nx` by `ny` cells. */
export function tileNoise(nx: number, ny: number, seed: number): Field {
  const rnd = makeRng(seed)
  const grid = Float32Array.from({ length: nx * ny }, rnd)
  return (u, v) => {
    const x = fract(u) * nx
    const y = fract(v) * ny
    const x0 = Math.floor(x) % nx
    const y0 = Math.floor(y) % ny
    const x1 = (x0 + 1) % nx
    const y1 = (y0 + 1) % ny
    let fx = x - Math.floor(x)
    let fy = y - Math.floor(y)
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    return mix(mix(grid[y0 * nx + x0], grid[y0 * nx + x1], fx), mix(grid[y1 * nx + x0], grid[y1 * nx + x1], fx), fy)
  }
}

/** Several sizes of noise on top of each other, 0..1. */
function layered(nx: number, ny: number, octaves: number, seed: number): Field {
  const parts = Array.from({ length: octaves }, (_, i) => tileNoise(nx << i, ny << i, seed + i * 101))
  const total = 2 - 2 ** (1 - octaves)
  return (u, v) => {
    let sum = 0
    let k = 1
    for (const p of parts) {
      sum += p(u, v) * k
      k /= 2
    }
    return sum / total
  }
}

interface Course {
  bottom: number
  top: number
  /** Where each stone begins; the last one runs on to the first plus one tile. */
  joints: number[]
}

/** Uneven courses of uneven stones, each course's joints clear of those under it. */
export function makeCourses(rows: number, stones: number, uneven: number, seed: number): Course[] {
  const rnd = makeRng(seed)
  const spread = (n: number): number[] => {
    const parts = Array.from({ length: n }, () => 1 + (rnd() - 0.5) * 2 * uneven)
    const sum = parts.reduce((a, b) => a + b, 0)
    return parts.map((p) => p / sum)
  }
  let y = 0
  return spread(rows).map((h, row) => {
    const bottom = y
    y += h
    let x = ((row % 2) * 0.5 + (rnd() - 0.5) * 0.3) / stones
    const joints = spread(stones).map((w) => {
      const at = x
      x += w
      return at
    })
    return { bottom, top: row === rows - 1 ? 1 : y, joints }
  })
}

interface StoneAt {
  id: number
  /** Metres in from the stone's nearest edge, rounded at its corners. */
  edge: number
  /** -1..1 across the stone. */
  x: number
  y: number
}

function stoneAt(courses: readonly Course[], u: number, v: number, tile: number, round: number, out: StoneAt): void {
  v = fract(v)
  let row = 0
  while (row < courses.length - 1 && v >= courses[row].top) row++
  const { bottom, top, joints } = courses[row]
  const at = joints[0] + fract(u - joints[0])
  let i = joints.length - 1
  while (i > 0 && at < joints[i]) i--
  const left = joints[i]
  const right = i === joints.length - 1 ? joints[0] + 1 : joints[i + 1]
  const dx = Math.min(at - left, right - at) * tile
  const dy = Math.min(v - bottom, top - v) * tile
  const rx = Math.max(0, round - dx)
  const ry = Math.max(0, round - dy)
  out.id = row * 64 + i
  out.edge = Math.min(dx, dy, round) - (rx > 0 && ry > 0 ? Math.hypot(rx, ry) - Math.max(rx, ry) : 0)
  out.x = ((at - left) / (right - left)) * 2 - 1
  out.y = ((v - bottom) / (top - bottom)) * 2 - 1
}

/** One pixel: height in metres, colour 0..1, occlusion, roughness, metalness, and cover where it is cut out. */
interface Pixel {
  h: number
  r: number
  g: number
  b: number
  ao: number
  rough: number
  metal: number
  cover: number
}
type Painter = (u: number, v: number, p: Pixel) => void

const shade = (p: Pixel, r: number, g: number, b: number, k: number): void => {
  p.r = r * k
  p.g = g * k
  p.b = b * k
}

interface Ashlar {
  rows: number
  stones: number
  uneven: number
  /** How deep the joints lie and how wide the worn edges are, metres. */
  joint: number
  worn: number
  seed: number
}

/** Coursed blocks: sunk joints, edges worn round, each stone a little proud of, tilted from and toned apart from the next. */
function ashlar(tile: number, a: Ashlar, face: (u: number, v: number, s: StoneAt, own: number, p: Pixel) => void): Painter {
  const courses = makeCourses(a.rows, a.stones, a.uneven, a.seed)
  const wob = layered(6, 6, 3, a.seed + 1)
  const wob2 = layered(6, 6, 3, a.seed + 2)
  const chip = layered(18, 18, 2, a.seed + 3)
  const rnd = makeRng(a.seed + 4)
  const own = Array.from({ length: a.rows * 64 }, () => [rnd(), rnd(), rnd()])
  const s: StoneAt = { id: 0, edge: 0, x: 0, y: 0 }
  return (u, v, p) => {
    stoneAt(courses, u + (wob(u, v) - 0.5) * 0.02, v + (wob2(u, v) - 0.5) * 0.016, tile, 0.055, s)
    const [tone, tx, ty] = own[s.id]
    face(u, v, s, tone, p)
    // Corners and edges break away where the chip noise says so.
    const wear = a.worn * (0.55 + 1.5 * smooth(0.5, 0.8, chip(u, v)))
    const body = smooth(0.004, wear, s.edge)
    const inside = smooth(0.002, 0.014, s.edge)
    p.h = body * (a.joint + tone * 0.012 + (tx - 0.5) * 0.012 * s.x + (ty - 0.5) * 0.012 * s.y + p.h)
    p.ao = mix(0.5, 1, smooth(-0.004, 0.045, s.edge))
    const k = mix(0.6, 1, inside) * (1 + 0.1 * body * (1 - smooth(wear, wear * 2.2, s.edge)))
    shade(p, p.r, p.g, p.b, k)
    p.rough = mix(0.97, p.rough, inside)
  }
}

function painterOf(id: SurfaceId): Painter {
  const tile = TILE[id]
  switch (id) {
    case 'granite': {
      const rock = graniteFace(11)
      const stain = layered(3, 5, 3, 14)
      return ashlar(tile, { rows: 5, stones: 3, uneven: 0.24, joint: 0.034, worn: 0.036, seed: 1 }, (u, v, _s, own, p) => {
        rock(u, v, p, 0.94 + own * 0.2 - smooth(0.55, 0.8, stain(u, v)) * 0.16)
      })
    }
    case 'monolith': {
      // One uncut stone: no joints, but the long shallow flutes the point chisel left, and scars where flakes came off.
      const rock = graniteFace(15)
      const tool = tileNoise(9, 64, 16)
      const where = layered(3, 3, 2, 17)
      const scars = layered(7, 7, 3, 18)
      const stain = layered(6, 2, 4, 19)
      return (u, v, p) => {
        const s = smooth(0.6, 0.66, scars(u, v))
        const t = tool(u, v) * smooth(0.4, 0.62, where(u, v))
        rock(u, v, p, 1 - smooth(0.5, 0.78, stain(u, v)) * 0.24 + s * 0.07 + (t - 0.2) * 0.07)
        p.h += t * 0.009 - s * 0.016
      }
    }
    case 'sandstone': {
      const lumps = layered(5, 9, 4, 21)
      const warp = layered(4, 4, 2, 22)
      const beds = tileNoise(3, 90, 23)
      const grain = tileNoise(250, 250, 24)
      const pits = layered(46, 46, 2, 25)
      return ashlar(tile, { rows: 7, stones: 4, uneven: 0.2, joint: 0.026, worn: 0.038, seed: 2 }, (u, v, _s, own, p) => {
        // Each block was cut from its own bed of rock, so the layers do not run on from one to the next.
        const bed = beds(u + own, v + (warp(u, v) - 0.5) * 0.05 + own * 0.7)
        const l = lumps(u, v)
        const g = grain(u, v)
        const pit = smooth(0.66, 0.8, pits(u, v))
        p.h = l * 0.014 + bed * 0.0055 + g * 0.0014 - pit * 0.008
        const k = 0.72 + (own - 0.5) * 0.18 + (bed - 0.5) * 0.16 + (l - 0.5) * 0.14 + (g - 0.5) * 0.08 - pit * 0.16
        shade(p, 1.04 + (bed - 0.5) * 0.08, 0.98, 0.9 - (bed - 0.5) * 0.12, k)
        p.rough = 0.9 - g * 0.06
      })
    }
    case 'carved': {
      const lumps = layered(5, 5, 3, 31)
      const grain = tileNoise(110, 110, 32)
      return (u, v, p) => {
        // A square coil cut between two rails.
        const x = u - 0.5 + (lumps(u, v) - 0.5) * 0.012
        const y = v - 0.5 + (lumps(v, u) - 0.5) * 0.012
        const side = Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : y > 0 ? 1 : 3
        const turn = Math.max(Math.abs(x), Math.abs(y)) / 0.125 + side / 4
        const coil = Math.abs(fract(turn) - 0.5) * 2
        const inCoil = Math.max(Math.abs(x), Math.abs(y)) < 0.37
        const rail = smooth(0.4, 0.42, Math.abs(y)) * smooth(0.5, 0.475, Math.abs(y))
        const cut = Math.max(inCoil ? smooth(0.34, 0.56, coil) : 0, rail)
        const l = lumps(u * 2, v * 2)
        p.h = cut * 0.03 + l * 0.008 + grain(u, v) * 0.0012
        p.ao = mix(0.55, 1, cut)
        shade(p, 1.03, 0.98, 0.9, mix(0.62, 0.72, cut) + (l - 0.5) * 0.3 + (grain(u, v) - 0.5) * 0.1)
        p.rough = 0.88
      }
    }
    case 'paving': {
      const lumps = layered(8, 8, 4, 41)
      const grain = tileNoise(220, 220, 42)
      const crack = layered(5, 5, 4, 43)
      return ashlar(tile, { rows: 5, stones: 4, uneven: 0.34, joint: 0.024, worn: 0.045, seed: 3 }, (u, v, _s, own, p) => {
        const l = lumps(u, v)
        const split = own > 0.62 ? smooth(0.012, 0.002, Math.abs(crack(u, v) - 0.5)) : 0
        p.h = l * 0.012 + grain(u, v) * 0.001 - split * 0.012
        shade(p, 1 + (own - 0.5) * 0.06, 0.98, 0.94 - (own - 0.5) * 0.08, 0.66 + (own - 0.5) * 0.2 + (l - 0.5) * 0.2 + (grain(u, v) - 0.5) * 0.08 - split * 0.25)
        // Trodden slabs are smoother in their middles.
        p.rough = 0.86 - l * 0.14
      })
    }
    case 'soil': {
      const lumps = layered(12, 12, 4, 51)
      const pebble = tileNoise(44, 44, 52)
      const damp = layered(3, 3, 3, 53)
      return (u, v, p) => {
        const l = lumps(u, v)
        const stone = smooth(0.76, 0.88, pebble(u, v))
        p.h = l * 0.05 + stone * 0.014
        p.ao = mix(0.6, 1, smooth(0.25, 0.6, l))
        const k = 0.45 + l * 0.4 - smooth(0.45, 0.75, damp(u, v)) * 0.16 + stone * 0.22
        shade(p, 1.05 - stone * 0.05, 0.98, 0.88 + stone * 0.1, k)
        p.rough = 0.96
      }
    }
    case 'clay': {
      const hand = layered(5, 26, 3, 61)
      const grain = tileNoise(200, 200, 62)
      const straw = tileNoise(24, 130, 63)
      const soot = layered(3, 3, 3, 64)
      const chips = layered(20, 20, 2, 65)
      return (u, v, p) => {
        const h = hand(u, v)
        const chip = smooth(0.7, 0.78, chips(u, v))
        p.h = h * 0.018 + grain(u, v) * 0.0014 - chip * 0.007
        p.ao = 1 - chip * 0.3
        const k = 0.68 + (h - 0.5) * 0.22 + (grain(u, v) - 0.5) * 0.1 - chip * 0.1 - smooth(0.45, 0.8, soot(u, v)) * 0.26
        const s = smooth(0.8, 0.92, straw(u, v)) * 0.12
        shade(p, 1.03 + s, 0.97 + s, 0.92, k)
        p.rough = 0.92
      }
    }
    case 'oak': {
      // Grain runs along u.
      const wave = layered(2, 6, 3, 71)
      const fibre = tileNoise(6, 170, 72)
      const ring = tileNoise(3, 26, 73)
      const split = tileNoise(4, 34, 74)
      return (u, v, p) => {
        const y = v + (wave(u, v) - 0.5) * 0.05
        const f = fibre(u, y)
        const r = ring(u, y)
        const s = smooth(0.86, 0.95, split(u, y))
        p.h = f * 0.0035 + r * 0.005 - s * 0.012
        p.ao = 1 - s * 0.55
        shade(p, 1.03, 0.97 - r * 0.03, 0.9 - r * 0.06, 0.52 + r * 0.24 + (f - 0.5) * 0.24 - s * 0.32)
        p.rough = 0.8 + f * 0.12
      }
    }
    case 'bronze': {
      const dents = layered(11, 11, 2, 81)
      const patina = layered(5, 5, 4, 82)
      const scratch = tileNoise(8, 150, 83)
      return (u, v, p) => {
        const d = dents(u, v)
        const green = smooth(0.52, 0.7, patina(u, v) + (0.5 - d) * 0.24)
        p.h = d * 0.007 + green * 0.0008 + scratch(u, v) * 0.0003
        p.ao = mix(0.75, 1, d)
        const k = 0.72 + (d - 0.5) * 0.3 + (scratch(u, v) - 0.5) * 0.08
        shade(p, mix(1, 0.52, green), mix(1, 0.8, green), mix(1, 1.05, green), k)
        p.rough = mix(0.36 + (1 - d) * 0.16, 0.84, green)
        p.metal = 1 - green * 0.85
      }
    }
    case 'moss': {
      const tufts = layered(30, 30, 3, 91)
      const blot = layered(5, 5, 4, 92)
      const dry = layered(4, 4, 2, 93)
      return (u, v, p) => {
        const t = tufts(u, v)
        // The blotches decide where moss grows; they go into alpha, as they are.
        p.h = blot(u, v)
        p.ao = 1
        const y = smooth(0.5, 0.75, dry(u, v)) * 0.22
        shade(p, 0.9 + y, 1, 0.7 - y, 0.35 + t * 0.75)
        p.rough = 1
      }
    }
    case 'leaves':
      return leafPainter()
  }
}

/** The face of a piece of granite: lumps, pits, and crystals of feldspar, quartz and mica. `k` lightens or darkens it. */
function graniteFace(seed: number): (u: number, v: number, p: Pixel, k: number) => void {
  const lumps = layered(6, 6, 5, seed)
  const pits = layered(34, 34, 2, seed + 40)
  const grain = layered(120, 120, 2, seed + 50)
  const warm = layered(9, 9, 3, seed + 60)
  return (u, v, p, k) => {
    const l = lumps(u, v)
    const g = grain(u, v)
    const pit = smooth(0.62, 0.8, pits(u, v))
    const quartz = smooth(0.66, 0.84, g)
    const mica = smooth(0.34, 0.18, g)
    p.h = l * 0.05 - pit * 0.007 + g * 0.0025
    const w = (warm(u, v) - 0.5) * 0.14
    shade(p, 1 + w, 0.985, 0.95 - w, k * (0.68 + (l - 0.5) * 0.36 + quartz * 0.1 - mica * 0.15 - pit * 0.1))
    p.rough = 0.88 - quartz * 0.16 - mica * 0.2
    p.ao = 1 - pit * 0.25
  }
}

/** A sprig: pointed leaves about a few twigs, the upper ones over the lower. */
function leafPainter(): Painter {
  const rnd = makeRng(1001)
  const LEAVES = 120
  const leaves = Array.from({ length: LEAVES }, (_, i) => {
    const a = rnd() * Math.PI * 2
    const far = Math.sqrt((LEAVES - i) / LEAVES) * 0.42
    const turn = a + (rnd() - 0.5) * 1.5
    return { x: 0.5 + Math.cos(a) * far, y: 0.5 + Math.sin(a) * far, c: Math.cos(turn), s: Math.sin(turn), len: 0.05 + rnd() * 0.032, k: 0.5 + (i / LEAVES) * 0.35 + rnd() * 0.15, warm: rnd() }
  })
  return (u, v, p) => {
    p.cover = 0
    p.h = 0
    p.rough = 0.62
    p.ao = 1
    shade(p, 0.85, 1, 0.6, 0.55)
    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i]
      const dx = u - l.x
      const dy = v - l.y
      const along = (dx * l.c + dy * l.s) / l.len
      if (along < -1 || along > 1) continue
      const across = (dy * l.c - dx * l.s) / l.len
      const width = 0.5 * (1 - along * along) * (1 - along * 0.35)
      if (Math.abs(across) > width) continue
      const rib = smooth(0.06, 0, Math.abs(across))
      const vein = smooth(0.7, 1, Math.sin((along - Math.abs(across) * 0.9) * 22))
      p.cover = 1
      p.h = 0.012 * (1 - Math.abs(across) / (width + 0.01)) - rib * 0.005 + i * 0.0002
      shade(p, 0.84 + l.warm * 0.2, 1, 0.58, l.k + rib * 0.16 + vein * 0.05)
      return
    }
  }
}

const toSrgb = (c: number): number => Math.round(clamp(c, 0, 1) * 255)
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** Paints a surface, `size` pixels a side (a power of two). The same id and size always give the same bytes. */
export function paintSurface(id: SurfaceId, size: number): PaintedSurface {
  const paint = painterOf(id)
  const n = size * size
  const color = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const orm = new Uint8Array(n * 4)
  const height = new Float32Array(n)
  const mean: [number, number, number] = [0, 0, 0]
  let covered = 0
  const p: Pixel = { h: 0, r: 0, g: 0, b: 0, ao: 1, rough: 1, metal: 0, cover: 1 }
  let lo = Infinity
  let hi = -Infinity
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      p.cover = 1
      p.metal = 0
      paint((x + 0.5) / size, (y + 0.5) / size, p)
      height[i] = p.h
      lo = Math.min(lo, p.h)
      hi = Math.max(hi, p.h)
      const o = i * 4
      color[o] = toSrgb(p.r)
      color[o + 1] = toSrgb(p.g)
      color[o + 2] = toSrgb(p.b)
      color[o + 3] = p.cover * 255
      orm[o] = toSrgb(p.ao)
      orm[o + 1] = toSrgb(p.rough)
      orm[o + 2] = toSrgb(p.metal)
      orm[o + 3] = 255
      if (p.cover > 0) {
        covered++
        for (let c = 0; c < 3; c++) mean[c] += linear(color[o + c] / 255)
      }
    }
  }
  for (let c = 0; c < 3; c++) mean[c] /= covered
  const step = (2 * TILE[id]) / size
  const wrap = size - 1
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const dx = (height[y * size + ((x + 1) & wrap)] - height[y * size + ((x - 1) & wrap)]) / step
      const dy = (height[((y + 1) & wrap) * size + x] - height[((y - 1) & wrap) * size + x]) / step
      const k = 127.5 / Math.hypot(dx, dy, 1)
      const o = i * 4
      normal[o] = Math.round(127.5 - dx * k)
      normal[o + 1] = Math.round(127.5 - dy * k)
      normal[o + 2] = Math.round(127.5 + k)
      normal[o + 3] = 255
      if (id !== 'leaves') color[o + 3] = Math.round(((height[i] - lo) / (hi - lo)) * 255)
    }
  }
  return { size, color, normal, orm, mean }
}
