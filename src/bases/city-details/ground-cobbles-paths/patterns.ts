// The stones as plain numbers: how a road tile is cut into stones, and the mosaic's designs. Pure.
import { hash2, wrap } from './noise.ts'
import type { CobbleCut, MosaicDesign } from './theme.ts'

/** One stone of a tile: its middle and size in metres, and its number. */
export interface StoneCell {
  x: number
  z: number
  w: number
  d: number
  id: number
  /** its corners round its middle (m), convex or nearly */
  outline: readonly (readonly [number, number])[]
}

export interface StonePattern {
  /** metres a tile covers, both ways; it repeats without a seam */
  tile: number
  cells: readonly StoneCell[]
  /** the stone at a spot, and how far (m) the spot is from the nearest joint */
  at(x: number, z: number, out: { id: number; edge: number }): void
}

/** Keeps the part of a convex outline where x * nx + z * nz <= d. */
function clip(poly: readonly [number, number][], nx: number, nz: number, d: number): [number, number][] {
  const out: [number, number][] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    const da = a[0] * nx + a[1] * nz - d
    const db = b[0] * nx + b[1] * nz - d
    if (da <= 0) out.push(a)
    if (da * db < 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  })
  return out
}

function spanOf(outline: readonly (readonly [number, number])[]): { w: number; d: number } {
  const xs = outline.map((p) => p[0])
  const zs = outline.map((p) => p[1])
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...zs) - Math.min(...zs) }
}

function voronoi(tile: number, n: number, jitter: number, hex: boolean, seed: number): StonePattern {
  const size = tile / n
  const px = new Float32Array(n * n)
  const pz = new Float32Array(n * n)
  const cells: StoneCell[] = []
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      px[k] = 0.5 + (hex ? (j % 2) * 0.5 - 0.25 : 0) + (hash2(i, j, seed) - 0.5) * jitter
      pz[k] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * jitter
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      const x = i + px[k]
      const z = j + pz[k]
      // a big square, cut down by the line half way to every neighbour
      let poly: [number, number][] = [[-2, -2], [2, -2], [2, 2], [-2, 2]]
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          if (di === 0 && dj === 0) continue
          const q = wrap(j + dj, n) * n + wrap(i + di, n)
          const nx = i + di + px[q] - x
          const nz = j + dj + pz[q] - z
          poly = clip(poly, nx, nz, (nx * nx + nz * nz) / 2)
        }
      }
      const outline = poly.map(([a, b]) => [a * size, b * size] as const)
      cells.push({ x: x * size, z: z * size, ...spanOf(outline), id: k, outline })
    }
  }
  return {
    tile,
    cells,
    at(x, z, out) {
      const gx = x / size
      const gz = z / size
      const ci = Math.floor(gx)
      const cj = Math.floor(gz)
      let best = 1e9
      let bi = 0
      let bj = 0
      let bx = 0
      let bz = 0
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = wrap(cj + j, n) * n + wrap(ci + i, n)
          const dx = ci + i + px[k] - gx
          const dz = cj + j + pz[k] - gz
          const d = dx * dx + dz * dz
          if (d < best) {
            best = d
            bi = ci + i
            bj = cj + j
            bx = dx
            bz = dz
          }
        }
      }
      let edge = 1e9
      for (let j = -2; j <= 2; j++) {
        for (let i = -2; i <= 2; i++) {
          if (i === 0 && j === 0) continue
          const k = wrap(bj + j, n) * n + wrap(bi + i, n)
          const dx = bi + i + px[k] - gx
          const dz = bj + j + pz[k] - gz
          const ex = dx - bx
          const ez = dz - bz
          const e = ((bx + dx) * 0.5 * ex + (bz + dz) * 0.5 * ez) / Math.hypot(ex, ez)
          if (e < edge) edge = e
        }
      }
      out.id = wrap(bj, n) * n + wrap(bi, n)
      out.edge = Math.max(0, edge) * size
    },
  }
}

/** Rows of cut stones, every other row set over by half; `wave` metres of swing for the rows. */
function courses(tile: number, rows: number, across: number, wave: number, corner: number, seed: number): StonePattern {
  const rowH = tile / rows
  const swing = (x: number): number => wave * Math.sin((x / tile) * Math.PI * 4)
  const joint = (row: number, k: number): number =>
    ((k + (row % 2) * 0.5 + (hash2(wrap(k, across), row, seed) - 0.5) * 0.34) / across) * tile
  const cells: StoneCell[] = []
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < across; k++) {
      const a = joint(r, k)
      const b = joint(r, k + 1)
      const m = (a + b) / 2
      const dz = (x: number): number => swing(m) - swing(x)
      const h = rowH / 2
      const outline = [[a - m, dz(a) - h], [b - m, dz(b) - h], [b - m, dz(b) + h], [a - m, dz(a) + h]] as const
      cells.push({ x: wrap(m, tile), z: wrap((r + 0.5) * rowH - swing(m), tile), w: b - a, d: rowH, id: r * across + k, outline })
    }
  }
  return {
    tile,
    cells,
    at(x, z, out) {
      const v = wrap(z + swing(x), tile)
      const row = Math.min(rows - 1, Math.floor(v / rowH))
      const u = wrap(x, tile)
      let k = Math.floor((u / tile) * across) - 2
      while (joint(row, k + 1) <= u) k++
      const dx = Math.min(u - joint(row, k), joint(row, k + 1) - u)
      const dz = Math.min(v - row * rowH, (row + 1) * rowH - v)
      const cx = Math.max(0, corner - dx)
      const cz = Math.max(0, corner - dz)
      out.id = row * across + wrap(k, across)
      out.edge = Math.max(0, cx > 0 && cz > 0 ? corner - Math.hypot(cx, cz) : Math.min(dx, dz))
    },
  }
}

export function cobblePattern(cut: CobbleCut, seed: number): StonePattern {
  switch (cut) {
    case 'round':
      return voronoi(2.8, 10, 0.62, false, seed)
    case 'hex':
      return voronoi(3, 8, 0.12, true, seed)
    case 'wave':
      return courses(2.4, 14, 10, 0.045, 0.03, seed)
    case 'slab':
      return courses(3.2, 9, 5, 0, 0.03, seed)
  }
}

/** The big flags of the open ground. */
export const flagPattern = (seed: number): StonePattern => voronoi(8, 8, 0.8, false, seed)

// ---------- the mosaic ----------

/** A closed shape of one sector: `u` 0..1 across the sector (it may reach into the next), `r` 0..1 from the middle out. */
export interface MosaicShape {
  /** which of the palette's mosaic colours: 1, 2 or 3 */
  tone: 1 | 2 | 3
  points: readonly (readonly [number, number])[]
  /** outlined in light, not metal */
  lit?: boolean
}

const STEPS = 10

/** A shape between two edges that both run from `r0` out to `r1`. */
function blade(tone: 1 | 2 | 3, r0: number, r1: number, left: (t: number) => number, right: (t: number) => number, lit = false): MosaicShape {
  const points: [number, number][] = []
  for (let i = 0; i <= STEPS; i++) points.push([left(i / STEPS), r0 + ((r1 - r0) * i) / STEPS])
  for (let i = STEPS; i >= 0; i--) points.push([right(i / STEPS), r0 + ((r1 - r0) * i) / STEPS])
  return { tone, points, lit }
}

/** A scale: a flat-footed arch of half width `half` round `u`, from `r` up by `rise`. */
function scale(tone: 1 | 2 | 3, u: number, half: number, r: number, rise: number, lit = false): MosaicShape {
  const points: [number, number][] = []
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (i / 12)
    points.push([u - Math.cos(a) * half, r + Math.sin(a) * rise])
  }
  return { tone, points, lit }
}

export function mosaicShapes(design: MosaicDesign): MosaicShape[] {
  switch (design) {
    // Stepped lozenges, like cut strata.
    case 'strata':
      return [
        { tone: 2, points: [[0, 0.58], [0.27, 0.78], [0.2, 0.94], [-0.2, 0.94], [-0.27, 0.78]] },
        { tone: 1, points: [[0.5, 0.2], [0.93, 0.52], [0.5, 0.93], [0.07, 0.52]] },
        { tone: 2, points: [[0.5, 0.33], [0.79, 0.54], [0.5, 0.81], [0.21, 0.54]] },
        { tone: 3, points: [[0.5, 0.44], [0.65, 0.56], [0.5, 0.7], [0.35, 0.56]], lit: true },
      ]
    // Rows of scales that grow outward, each set over by half.
    case 'ripples':
      return [
        scale(1, 0.5, 0.48, 0.7, 0.23),
        scale(2, 0.5, 0.31, 0.7, 0.15),
        scale(3, 0.5, 0.15, 0.7, 0.08, true),
        scale(2, 0, 0.48, 0.47, 0.2),
        scale(1, 0, 0.29, 0.47, 0.12),
        scale(1, 0.5, 0.47, 0.27, 0.16),
        scale(3, 0.5, 0.24, 0.27, 0.08),
      ]
    // Leaning tongues, a hot heart in each.
    case 'tongues': {
      const lean = (t: number): number => 0.42 * t * t
      const belly = (t: number, w: number): number => w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.8)
      return [
        blade(2, 0.44, 0.88, (t) => -0.02 + lean(t) * 0.8 - belly(t, 0.15), (t) => -0.02 + lean(t) * 0.8 + belly(t, 0.15)),
        blade(1, 0.2, 0.95, (t) => 0.32 + lean(t) - belly(t, 0.3), (t) => 0.32 + lean(t) + belly(t, 0.3)),
        blade(3, 0.27, 0.68, (t) => 0.33 + lean(t) * 0.32 - belly(t, 0.13), (t) => 0.33 + lean(t) * 0.32 + belly(t, 0.13), true),
      ]
    }
    // A mill of curved vanes.
    case 'vanes': {
      const sweep = (t: number): number => 1.1 * t - 0.35 * t * t
      return [
        blade(1, 0.18, 0.93, (t) => sweep(t) + 0.06, (t) => sweep(t) + 0.06 + 0.5 * Math.pow(Math.sin(Math.PI * (0.12 + t * 0.8)), 0.7)),
        blade(2, 0.34, 0.86, (t) => sweep(0.2 + t * 0.7) + 0.68, (t) => sweep(0.2 + t * 0.7) + 0.68 + 0.17 * Math.sin(Math.PI * (0.08 + t * 0.84))),
        blade(3, 0.5, 0.78, (t) => sweep(0.42 + t * 0.37) + 0.22, (t) => sweep(0.42 + t * 0.37) + 0.22 + 0.16 * Math.sin(Math.PI * t), true),
      ]
    }
  }
}

/** Which shape covers a spot (the last one drawn wins): its tone, 0 for the ground between. */
export function mosaicTone(shapes: readonly MosaicShape[], u: number, r: number): 0 | 1 | 2 | 3 {
  for (let s = shapes.length - 1; s >= 0; s--) {
    const p = shapes[s].points
    for (let k = -2; k <= 1; k++) {
      const x = u - k
      let inside = false
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (p[i][1] > r !== p[j][1] > r && x < ((p[j][0] - p[i][0]) * (r - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside
      }
      if (inside) return shapes[s].tone
    }
  }
  return 0
}
