// Upright rectangles joined into one outline, and an outline turned into the line a kerb is swept along. Pure.
import { inPolygon, type Point, type Rect } from '../../layout/index.ts'

const cm = (v: number): number => Math.round(v * 100) / 100

/** Openings narrower than this are closed over: no kerb fits round them. */
export const LEAST_NOTCH = 1.2

/**
 * The outlines of the rectangles together. Outer ones run one way, holes the other: the inside is always to the left
 * of the way along, seen with x to the right and z up. Corners only; every edge runs along x or z.
 */
export function outlines(rects: readonly Rect[]): Point[][] {
  if (!rects.length) return []
  const xs = [...new Set(rects.flatMap((r) => [cm(r.minX), cm(r.maxX)]))].sort((a, b) => a - b)
  const zs = [...new Set(rects.flatMap((r) => [cm(r.minZ), cm(r.maxZ)]))].sort((a, b) => a - b)
  const ix = new Map(xs.map((v, i) => [v, i]))
  const iz = new Map(zs.map((v, i) => [v, i]))
  const w = xs.length - 1
  const h = zs.length - 1
  const full = new Uint8Array(w * h)
  for (const r of rects) {
    const x1 = ix.get(cm(r.maxX))!
    const z1 = iz.get(cm(r.maxZ))!
    for (let j = iz.get(cm(r.minZ))!; j < z1; j++) full.fill(1, j * w + ix.get(cm(r.minX))!, j * w + x1)
  }
  close(full, w, h, xs, zs)

  // Edges leave each corner in at most two directions: 0 +x, 1 +z, 2 -x, 3 -z.
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= w || j >= h ? 0 : full[j * w + i])
  const out = new Map<number, number[]>()
  const W = w + 1
  const edge = (i: number, j: number, dir: number): void => {
    const k = j * W + i
    const list = out.get(k)
    if (list) list.push(dir)
    else out.set(k, [dir])
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!at(i, j)) continue
    if (!at(i, j - 1)) edge(i, j, 0)
    if (!at(i + 1, j)) edge(i + 1, j, 1)
    if (!at(i, j + 1)) edge(i + 1, j + 1, 2)
    if (!at(i - 1, j)) edge(i, j + 1, 3)
  }
  const step = [1, W, -1, -W]
  const loops: Point[][] = []
  for (const [start, dirs] of out) {
    while (dirs.length) {
      let dir = dirs.pop()!
      const first = dir
      let k = start
      const loop: Point[] = []
      let before = -1
      for (;;) {
        if (dir !== before) loop.push({ x: xs[k % W], z: zs[Math.floor(k / W)] })
        before = dir
        k += step[dir]
        if (k === start) break
        const next = out.get(k)!
        // Two ways on where two squares touch by a corner: the left one keeps them apart.
        const left = next.indexOf((dir + 1) % 4)
        dir = next.splice(left >= 0 ? left : 0, 1)[0]
      }
      if (before === first) loop.shift()
      loops.push(loop)
    }
  }
  return loops
}

/** Fills whatever is open but too narrow, along x and along z. */
function close(full: Uint8Array, w: number, h: number, xs: readonly number[], zs: readonly number[]): void {
  const sweep = (n: number, m: number, line: readonly number[], cell: (a: number, b: number) => number): void => {
    for (let b = 0; b < m; b++) {
      let last = -1
      for (let a = 0; a < n; a++) {
        if (!full[cell(a, b)]) continue
        if (last >= 0 && a - last > 1 && line[a] - line[last + 1] < LEAST_NOTCH) for (let c = last + 1; c < a; c++) full[cell(c, b)] = 1
        last = a
      }
    }
  }
  sweep(w, h, xs, (a, b) => b * w + a)
  sweep(h, w, zs, (a, b) => a * w + b)
}

export function signedArea(loop: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]
    const b = loop[(i + 1) % loop.length]
    sum += a.x * b.z - b.x * a.z
  }
  return sum / 2
}

/**
 * Which outer ring each thing lies in: the smallest one round it. Rings nest (a town inside a ring road's hole), so
 * lying inside a ring is not enough. `at` is any point of the thing; -1 where no ring holds it.
 */
export function owners(rings: readonly (readonly Point[])[], at: readonly Point[]): number[] {
  const size = rings.map((r) => Math.abs(signedArea(r)))
  return at.map((p) => rings.reduce((best, r, i) => (inPolygon(r, p.x, p.z) && (best < 0 || size[i] < size[best]) ? i : best), -1))
}

/** A point on a line to sweep along: `x + mx * d` is the same point `d` metres further in. */
export interface Station extends Point {
  mx: number
  mz: number
  /** Metres from the loop's start. */
  s: number
}

export interface CornerRules {
  /** Radius where roads meet, and round the outside of a bend. */
  inner: number
  outer: number
  /** Steps in a quarter turn. */
  steps: number
  /** Longest straight piece; 0 leaves them whole. */
  piece?: number
}

/** The least radius a kerb and its gutter can be swept round. */
const LEAST_RADIUS = 0.8

/** A loop with its corners rounded. Closed: the last station is the first one again, a whole loop further on. */
export function stations(loop: readonly Point[], rules: CornerRules): Station[] {
  const n = loop.length
  const side = (i: number): { dx: number; dz: number; len: number } => {
    const a = loop[((i % n) + n) % n]
    const b = loop[(((i + 1) % n) + n) % n]
    const len = Math.abs(b.x - a.x) + Math.abs(b.z - a.z)
    return { dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len }
  }
  const turn = (i: number): number => {
    const p = side(i - 1)
    const q = side(i)
    return p.dx * q.dz - p.dz * q.dx
  }
  const pts: Omit<Station, 's'>[] = []
  for (let i = 0; i < n; i++) {
    const p = side(i - 1)
    const q = side(i)
    const t = turn(i)
    // The end of a road: two outward corners close together.
    const cap = t > 0 && ((turn(i + 1) > 0 && q.len < 8.6) || (turn(i - 1) > 0 && p.len < 8.6))
    let r = Math.min(t < 0 ? rules.inner : cap ? LEAST_RADIUS : rules.outer, p.len / 2, q.len / 2)
    if (r < LEAST_RADIUS) r = 0
    const c = loop[i]
    // Inward is to the left of the way along.
    const pn = { x: -p.dz, z: p.dx }
    const qn = { x: -q.dz, z: q.dx }
    if (!r) {
      pts.push({ x: c.x, z: c.z, mx: pn.x + qn.x, mz: pn.z + qn.z })
      continue
    }
    const mid = { x: c.x - p.dx * r + pn.x * r * t, z: c.z - p.dz * r + pn.z * r * t }
    for (let k = 0; k <= rules.steps; k++) {
      const a = (k / rules.steps) * (Math.PI / 2)
      const nx = pn.x * Math.cos(a) + qn.x * Math.sin(a)
      const nz = pn.z * Math.cos(a) + qn.z * Math.sin(a)
      pts.push({ x: mid.x - nx * r * t, z: mid.z - nz * r * t, mx: nx, mz: nz })
    }
  }
  const out: Station[] = []
  let s = 0
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length]
    if (i) {
      const a = pts[i - 1]
      const len = Math.hypot(p.x - a.x, p.z - a.z)
      if (len < 1e-4) continue
      const parts = rules.piece ? Math.max(1, Math.round(len / rules.piece)) : 1
      for (let k = 1; k < parts; k++) {
        const t = k / parts
        // Along a straight piece inward is square to it, whatever the corner's own mitre is.
        out.push({ x: a.x + (p.x - a.x) * t, z: a.z + (p.z - a.z) * t, mx: -(p.z - a.z) / len, mz: (p.x - a.x) / len, s: s + len * t })
      }
      s += len
    }
    out.push({ ...p, s })
  }
  return out
}

export const inRectBy = (r: Rect, x: number, z: number, pad = 0): boolean =>
  x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad

export const overlaps = (a: Rect, b: Rect, pad = 0): boolean =>
  a.minX < b.maxX + pad && a.maxX > b.minX - pad && a.minZ < b.maxZ + pad && a.maxZ > b.minZ - pad
