// Finding the way through the base's streets (pure): a grid of the ground inside the walls, and for each goal the
// walking distance from everywhere. Open ground costs more than a street, so squads keep to the streets. The game's own
// grid (src/game/siege-tools.ts) has 4 m cells for a kilometre of road; stalls and streets here need 1 m.
import { distanceToPolygon, distanceToSegment, inPolygon, type BaseLayout, type Point, type Polygon } from '../../layout/index.ts'

export const NAV = {
  cell: 1,
  /** Room a file of soldiers needs beside a wall. */
  room: 0.8,
  offStreet: 1.8,
  /** How many cells ahead a walker looks for a straight way. */
  ahead: 7,
} as const

export interface InnerNav {
  minX: number
  minZ: number
  cols: number
  rows: number
  /** What a metre costs in each cell; 0 = blocked. */
  cost: Float32Array
}

/** Walking distance to one goal from each cell; Infinity where no way leads. */
export type Field = Float32Array

const DX = [1, -1, 0, 0, 1, 1, -1, -1]
const DZ = [0, 0, 1, -1, 1, -1, 1, -1]

export function makeNav(layout: BaseLayout, extra: readonly Polygon[] = []): InnerNav {
  const { inner } = layout.walls
  const cols = Math.floor((inner.maxX - inner.minX) / NAV.cell)
  const rows = Math.floor((inner.maxZ - inner.minZ) / NAV.cell)
  const nav: InnerNav = { minX: inner.minX, minZ: inner.minZ, cols, rows, cost: new Float32Array(cols * rows) }
  const solids = [...layout.solids.map((s) => s.area), ...extra]
  for (let i = 0; i < nav.cost.length; i++) {
    const { x, z } = cellMid(nav, i)
    const wall = Math.min(x - inner.minX, inner.maxX - x, z - inner.minZ, inner.maxZ - z)
    if (wall < NAV.room || solids.some((s) => distanceToPolygon(s, x, z) < NAV.room)) continue
    const street =
      layout.zones.some((zn) => inPolygon(zn.area, x, z)) ||
      layout.paths.some((p) => distanceToSegment(p.start, p.end, x, z) <= p.width / 2)
    nav.cost[i] = street ? 1 : NAV.offStreet
  }
  return nav
}

export function cellAt(nav: InnerNav, x: number, z: number): number {
  const c = Math.floor((x - nav.minX) / NAV.cell)
  const r = Math.floor((z - nav.minZ) / NAV.cell)
  return c < 0 || r < 0 || c >= nav.cols || r >= nav.rows ? -1 : r * nav.cols + c
}

function cellMid(nav: InnerNav, i: number): Point {
  return { x: nav.minX + ((i % nav.cols) + 0.5) * NAV.cell, z: nav.minZ + (Math.floor(i / nav.cols) + 0.5) * NAV.cell }
}

export function isOpen(nav: InnerNav, x: number, z: number): boolean {
  const i = cellAt(nav, x, z)
  return i >= 0 && nav.cost[i] > 0
}

/** The nearest place with room to stand. */
export function nearestOpen(nav: InnerNav, x: number, z: number): Point {
  if (isOpen(nav, x, z)) return { x, z }
  let best: Point = { x, z }
  let bestD = Infinity
  for (let i = 0; i < nav.cost.length; i++) {
    if (nav.cost[i] === 0) continue
    const p = cellMid(nav, i)
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < bestD) {
      best = p
      bestD = d
    }
  }
  return best
}

/** Whether a straight walk meets nothing solid. */
export function isClear(nav: InnerNav, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (NAV.cell / 2)))
  for (let i = 1; i <= n; i++) if (!isOpen(nav, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false
  return true
}

/** The cell a step in direction `k` leads to; -1 off the grid, onto something solid or past its corner. */
function step(nav: InnerNav, i: number, k: number): number {
  const c = (i % nav.cols) + DX[k]
  const r = Math.floor(i / nav.cols) + DZ[k]
  if (c < 0 || r < 0 || c >= nav.cols || r >= nav.rows) return -1
  const to = r * nav.cols + c
  if (nav.cost[to] === 0) return -1
  if (k > 3 && (nav.cost[to - DX[k]] === 0 || nav.cost[to - DZ[k] * nav.cols] === 0)) return -1
  return to
}

export function makeField(nav: InnerNav, x: number, z: number): Field {
  const field = new Float32Array(nav.cost.length).fill(Infinity)
  const goal = nearestOpen(nav, x, z)
  const queue = [cellAt(nav, goal.x, goal.z)]
  if (queue[0] < 0) return field
  const waiting = new Uint8Array(field.length)
  field[queue[0]] = 0
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]
    waiting[i] = 0
    for (let k = 0; k < 8; k++) {
      const to = step(nav, i, k)
      if (to < 0) continue
      const d = field[i] + ((nav.cost[i] + nav.cost[to]) / 2) * (k > 3 ? Math.SQRT2 : 1) * NAV.cell
      if (d >= field[to] - 1e-4) continue
      field[to] = d
      if (waiting[to]) continue
      waiting[to] = 1
      queue.push(to)
    }
  }
  return field
}

/** Where to head next from `x, z` on the way to a field's goal, written to `out`. False: already in the goal's cell, or no way. */
export function wayOn(nav: InnerNav, field: Field, x: number, z: number, out: Point): boolean {
  let i = cellAt(nav, x, z)
  if (i < 0 || !Number.isFinite(field[i])) return false
  let found = false
  for (let n = 0; n < NAV.ahead; n++) {
    let best = -1
    for (let k = 0; k < 8; k++) {
      const to = step(nav, i, k)
      if (to >= 0 && field[to] < field[best < 0 ? i : best]) best = to
    }
    if (best < 0) break
    i = best
    const mx = nav.minX + ((i % nav.cols) + 0.5) * NAV.cell
    const mz = nav.minZ + (Math.floor(i / nav.cols) + 0.5) * NAV.cell
    // the next cell is always taken, or a walker on a corner would find no way at all
    if (n > 0 && !isClear(nav, x, z, mx, mz)) break
    out.x = mx
    out.z = mz
    found = true
  }
  return found
}
