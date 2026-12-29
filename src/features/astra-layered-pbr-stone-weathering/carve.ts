// Carves one tile of weathered stone as plain numbers: no Three, no page, no random but a seeded one, so the same size
// gives the same stone everywhere (node tests, a phone, a desktop). Everything wraps at the tile's edges, so it repeats
// without a seam; the shader then lays it on from three sides in world space.
//
// Two RGBA pictures come out of it:
//   colour  rgb  the stone's own colour as a multiplier, stored halved (0.5 = leave the colour as it is)
//           a    ambient occlusion: the cracks, pits and the foot of every raised flake
//   surface rg   the tangent-space normal's x and y (0.5 = flat)
//           b    roughness
//           a    local relief: under 0.5 a crevice (where moss, dust, water and snow gather), over 0.5 a raised, worn edge
//
// What is in the stone: a fine mineral grain (pale feldspar, dark glinting mica), slow tone drift and iron stains,
// spalled flakes with their own height, a net of fractures between them and finer hair cracks, weathering pits, and
// chipped, rounded rims where the flakes meet a crack.

/** How the tile is carved; the defaults are the arena's granite-like stone. */
export const CARVE = {
  /** flakes across the tile (fracture cells) */
  flakes: 4,
  /** finer hair cracks across the tile */
  hair: 12,
  /** weathering pits across the tile */
  pits: 19,
  /** mineral flecks across the tile */
  flecks: 72,
  /** share of the borders between flakes that stay closed (0..1) */
  open: 0.42,
  /** crack half-width as a share of a flake */
  crack: 0.032,
  hairCrack: 0.04,
  /** share of pit cells that are really pitted */
  pitShare: 0.26,
  /** how far a flake stands above or sinks under its neighbours */
  flakeStep: 0.11,
  /** blur for the local relief, as a share of the tile */
  reliefBlur: 1 / 48,
  /** normal strength: height units to slope */
  normal: 5.5,
  seed: 7349,
} as const

export interface StoneTile {
  size: number
  colour: Uint8Array<ArrayBuffer>
  surface: Uint8Array<ArrayBuffer>
}

// ---- seeded, wrapping noise ----

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function wrap(i: number, p: number): number {
  const m = i % p
  return m < 0 ? m + p : m
}

/** Value noise at (u, v) in tile units 0..1, with `p` lattice cells across: it wraps at the tile's edge. */
function value(u: number, v: number, p: number, s: number): number {
  const x = u * p
  const y = v * p
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let fx = x - ix
  let fy = y - iy
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const x0 = wrap(ix, p)
  const y0 = wrap(iy, p)
  const x1 = wrap(ix + 1, p)
  const y1 = wrap(iy + 1, p)
  const a = hash(x0, y0, s)
  const b = hash(x1, y0, s)
  const c = hash(x0, y1, s)
  const d = hash(x1, y1, s)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

/** Fractal value noise, 0..1, from `p` cells across doubling `oct` times. */
function fbm(u: number, v: number, p: number, oct: number, s: number): number {
  let sum = 0
  let amp = 0.5
  let norm = 0
  for (let o = 0; o < oct; o++) {
    sum += value(u, v, p, s + o * 101) * amp
    norm += amp
    amp *= 0.52
    p *= 2
  }
  return sum / norm
}

/** The nearest two jittered cell points of a wrapping Worley pattern, written into `out`: [F1, F2, id of the nearest,
 *  id of the second]. */
function worley(u: number, v: number, p: number, s: number, out: Float64Array): void {
  const x = u * p
  const y = v * p
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let f1 = 9
  let f2 = 9
  let id = 0
  let id2 = 0
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, p)
      const cy = wrap(iy + j, p)
      const px = ix + i + 0.08 + hash(cx, cy, s) * 0.84
      const py = iy + j + 0.08 + hash(cx, cy, s + 17) * 0.84
      const dx = px - x
      const dy = py - y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d < f1) {
        f2 = f1
        id2 = id
        f1 = d
        id = hash(cx, cy, s + 31)
      } else if (d < f2) {
        f2 = d
        id2 = hash(cx, cy, s + 31)
      }
    }
  }
  out[0] = f1
  out[1] = f2
  out[2] = id
  out[3] = id2
}

/** One number for the border between two cells, the same from either side. */
function pairOf(a: number, b: number, s: number): number {
  const lo = Math.floor(Math.min(a, b) * 65536)
  const hi = Math.floor(Math.max(a, b) * 65536)
  return hash(lo, hi, s)
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** A wrapping box blur of `src` (size x size) into `dst`, radius `r` pixels, run twice (close to a gaussian). */
function blur(src: Float32Array, dst: Float32Array, size: number, r: number): void {
  const tmp = new Float32Array(src.length)
  const pass = (from: Float32Array, to: Float32Array): void => {
    const w = 2 * r + 1
    for (let y = 0; y < size; y++) {
      const row = y * size
      let acc = 0
      for (let k = -r; k <= r; k++) acc += from[row + wrap(k, size)]
      for (let x = 0; x < size; x++) {
        to[row + x] = acc / w
        acc += from[row + wrap(x + r + 1, size)] - from[row + wrap(x - r, size)]
      }
    }
    for (let x = 0; x < size; x++) {
      let acc = 0
      for (let k = -r; k <= r; k++) acc += to[wrap(k, size) * size + x]
      for (let y = 0; y < size; y++) {
        tmp[y * size + x] = acc / w
        acc += to[wrap(y + r + 1, size) * size + x] - to[wrap(y - r, size) * size + x]
      }
    }
    to.set(tmp)
  }
  pass(src, dst)
  pass(dst, dst)
}

function byte(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255)
}

/**
 * Carves the tile in steps: each `next()` carves some rows, so a page can spread the work over several frames behind
 * its loading screen. Done when it gives back the tile.
 */
export function carver(size: number, seed: number = CARVE.seed): { next(rows: number): StoneTile | null; progress(): number } {
  const n = size * size
  const height = new Float32Array(n)
  const mica = new Float32Array(n)
  const tone = new Float32Array(n)
  const stain = new Float32Array(n)
  const rim = new Float32Array(n)
  const crackAt = new Float32Array(n)
  const cell = new Float64Array(4)
  let row = 0
  let done: StoneTile | null = null

  const carveRow = (y: number): void => {
    const v = (y + 0.5) / size
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const i = y * size + x
      // the fractures wander: two octaves of drift, so no border runs straight
      const wu = u + (value(u, v, 5, seed + 3) - 0.5) * 0.06 + (value(u, v, 23, seed + 5) - 0.5) * 0.012
      const wv = v + (value(u, v, 5, seed + 4) - 0.5) * 0.06 + (value(u, v, 23, seed + 6) - 0.5) * 0.012
      const grain = fbm(u, v, 16, 4, seed + 10)
      // the surface's own tooth: sand-blasted grain, finer than the eye picks out one by one
      const tooth = (value(u, v, 96, seed + 12) - 0.5) * 0.06 + (value(u, v, 192, seed + 13) - 0.5) * 0.035
      const drift = fbm(u, v, 3, 3, seed + 20)
      worley(wu, wv, CARVE.flakes, seed + 30, cell)
      const edge = cell[1] - cell[0]
      const flake = (cell[2] - 0.5) * 2
      // only some borders between flakes have opened, and an open one narrows and closes along its length
      const open = smooth(CARVE.open, CARVE.open + 0.2, pairOf(cell[2], cell[3], seed + 33)) * smooth(0.25, 0.55, value(u, v, 9, seed + 35))
      const width = CARVE.crack * (0.45 + 0.75 * value(u, v, 17, seed + 36))
      const crack = (1 - smooth(width * 0.3, width, edge)) * open
      // where a border has not opened the flakes still meet at a faint seam and a small step
      const seam = (1 - smooth(0, CARVE.crack * 0.5, edge)) * (1 - open) * 0.35
      // the worn, rounded rim of each flake falling away into the crack, chipped where noise bites into it
      const chipNoise = value(u, v, 40, seed + 40)
      const rimBand = (1 - smooth(width, width * 4.2, edge)) * open
      const chip = rimBand * smooth(0.55, 0.8, chipNoise)
      worley(wu, wv, CARVE.hair, seed + 50, cell)
      const hairEdge = cell[1] - cell[0]
      // hair cracks only in part of the stone, not a regular net
      const hairOn = smooth(0.5, 0.75, value(u, v, 5, seed + 55)) * smooth(0.3, 0.7, pairOf(cell[2], cell[3], seed + 57))
      const hair = (1 - smooth(CARVE.hairCrack * 0.3, CARVE.hairCrack, hairEdge)) * hairOn
      worley(u, v, CARVE.pits, seed + 60, cell)
      const pitOn = cell[2] < CARVE.pitShare ? 1 : 0
      const pitR = 0.1 + cell[2] / CARVE.pitShare * 0.22
      const pitShape = cell[0] + (value(u, v, 64, seed + 62) - 0.5) * 0.12
      const pit = pitOn * (1 - smooth(pitR * 0.35, pitR, pitShape)) * (0.5 + cell[3] * 0.5)
      height[i] = 0.5 + (grain - 0.5) * 0.24 + tooth + (drift - 0.5) * 0.18 + flake * CARVE.flakeStep * (0.4 + 0.6 * open)
        - crack * 0.42 - seam * 0.08 - hair * 0.08 - pit * 0.16 - chip * 0.1 - rimBand * 0.06
      rim[i] = rimBand * (1 - crack) * (1 - chip * 0.6)
      crackAt[i] = Math.max(crack, hair * 0.6, seam * 0.5)
      // mineral grain: round flecks of dark mica that glint, soft patches of pale feldspar
      worley(u, v, CARVE.flecks, seed + 70, cell)
      const fleckR = 0.16 + cell[3] * 0.22
      mica[i] = cell[2] < 0.24 ? 1 - smooth(fleckR * 0.45, fleckR, cell[0]) : 0
      const feldspar = smooth(0.58, 0.78, fbm(u, v, 48, 2, seed + 72))
      tone[i] = (drift - 0.5) * 0.24 + feldspar * 0.11 + (grain - 0.5) * 0.16 + tooth * 0.8
      stain[i] = smooth(0.58, 0.8, fbm(u, v, 4, 3, seed + 80))
    }
  }

  const finish = (): StoneTile => {
    const near = new Float32Array(n)
    const wide = new Float32Array(n)
    blur(height, near, size, Math.max(1, Math.round(size * CARVE.reliefBlur)))
    blur(height, wide, size, Math.max(2, Math.round(size / 18)))
    const colour = new Uint8Array(n * 4)
    const surface = new Uint8Array(n * 4)
    const k = CARVE.normal * size / 512
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const l = y * size + wrap(x - 1, size)
        const r = y * size + wrap(x + 1, size)
        const t = wrap(y - 1, size) * size + x
        const b = wrap(y + 1, size) * size + x
        // central differences, the slope of the stone; scaled to the pixel size so every size reads alike
        let nx = (height[l] - height[r]) * k
        let ny = (height[t] - height[b]) * k
        const len = Math.sqrt(nx * nx + ny * ny + 1)
        nx /= len
        ny /= len
        const relief = height[i] - near[i]
        const hollow = Math.max(0, wide[i] - height[i])
        const ao = 1 - Math.min(0.72, hollow * 2.6 + crackAt[i] * 0.42)
        // colour: grime in the cracks, the iron stain, the grain; a pale, fresh rim where the edges are worn
        let lum = 1 + tone[i] - crackAt[i] * 0.34 + rim[i] * 0.1 - mica[i] * 0.45
        lum = Math.max(0.25, lum)
        const warm = stain[i] * 0.11
        const o = i * 4
        colour[o] = byte((lum * (1 + warm)) * 0.5)
        colour[o + 1] = byte((lum * (1 + warm * 0.25)) * 0.5)
        colour[o + 2] = byte((lum * (1 - warm * 0.7)) * 0.5)
        colour[o + 3] = byte(ao)
        surface[o] = byte(nx * 0.5 + 0.5)
        surface[o + 1] = byte(ny * 0.5 + 0.5)
        surface[o + 2] = byte(0.8 + (fbm((x + 0.5) / size, (y + 0.5) / size, 24, 2, seed + 90) - 0.5) * 0.16
          + crackAt[i] * 0.12 - mica[i] * 0.42 - rim[i] * 0.16)
        surface[o + 3] = byte(0.5 + relief * 3.2)
      }
    }
    return { size, colour, surface }
  }

  return {
    next(rows) {
      if (done) return done
      const end = Math.min(size, row + Math.max(1, rows))
      for (; row < end; row++) carveRow(row)
      if (row >= size) done = finish()
      return done
    },
    progress: () => row / size,
  }
}

/** The whole tile at once (tests, tools). */
export function carveStone(size: number, seed: number = CARVE.seed): StoneTile {
  const c = carver(size, seed)
  let t: StoneTile | null = null
  while (!t) t = c.next(size)
  return t
}
