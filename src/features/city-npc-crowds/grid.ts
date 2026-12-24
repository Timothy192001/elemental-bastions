// Where one can walk in the yard (pure): a grid cut from the very shapes the player bumps into, so whatever is built or
// put down later is walked round as well. Only ground that can be reached from the gate road counts.
import type { Rect } from '../../bases/layout/index.ts'
import { inside, type Shape } from '../../bases/walker/index.ts'

export const GRID = {
  /** metres a cell */
  cell: 0.6,
  /** room kept from walls by somebody's middle */
  body: 0.42,
  /** clearance is counted up to here (m) */
  roomy: 3,
} as const

type Point = { x: number; z: number }

/** How far a point is from a shape's edge, 0 inside it. */
function gap(s: Shape, x: number, z: number): number {
  if (inside(s, x, z)) return 0
  let best = Infinity
  for (let i = 0; i < s.pts.length; i++) {
    const [ax, az] = s.pts[i]
    const [bx, bz] = s.pts[(i + 1) % s.pts.length]
    const ex = bx - ax
    const ez = bz - az
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)))
    best = Math.min(best, Math.hypot(ax + ex * u - x, az + ez * u - z))
  }
  return best
}

export class WalkGrid {
  readonly wide: number
  readonly deep: number
  /** metres to the nearest wall, at most `roomy`; 0 where nobody can be */
  readonly room: Float32Array
  private readonly area: Rect
  // one search at a time: kept, so that a path costs no memory
  private readonly cost: Float32Array
  private readonly from: Int32Array
  private readonly seen: Uint32Array
  private readonly heap: number[] = []
  private readonly rank: Float32Array
  private turn = 0

  /** `start`: the ground everybody has to be able to reach. */
  constructor(area: Rect, shapes: readonly Shape[], start: Point) {
    this.area = area
    this.wide = Math.max(1, Math.floor((area.maxX - area.minX) / GRID.cell))
    this.deep = Math.max(1, Math.floor((area.maxZ - area.minZ) / GRID.cell))
    const n = this.wide * this.deep
    this.room = new Float32Array(n)
    this.cost = new Float32Array(n)
    this.rank = new Float32Array(n)
    this.from = new Int32Array(n)
    this.seen = new Uint32Array(n)
    for (let j = 0; j < this.deep; j++) for (let i = 0; i < this.wide; i++) {
      const { x, z } = this.middle(j * this.wide + i)
      this.room[j * this.wide + i] = Math.min(GRID.roomy, x - area.minX, area.maxX - x, z - area.minZ, area.maxZ - z)
    }
    const { cell, roomy } = GRID
    for (const s of shapes) {
      const i0 = Math.max(0, Math.floor((s.minX - roomy - area.minX) / cell))
      const i1 = Math.min(this.wide - 1, Math.ceil((s.maxX + roomy - area.minX) / cell))
      const j0 = Math.max(0, Math.floor((s.minZ - roomy - area.minZ) / cell))
      const j1 = Math.min(this.deep - 1, Math.ceil((s.maxZ + roomy - area.minZ) / cell))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = j * this.wide + i
        const x = area.minX + (i + 0.5) * cell
        const z = area.minZ + (j + 0.5) * cell
        // (the box round it is never further than the shape itself)
        const box = Math.hypot(Math.max(s.minX - x, 0, x - s.maxX), Math.max(s.minZ - z, 0, z - s.maxZ))
        if (box < this.room[c]) this.room[c] = Math.min(this.room[c], gap(s, x, z))
      }
    }
    for (let c = 0; c < n; c++) if (this.room[c] < GRID.body) this.room[c] = 0
    this.reach(start)
  }

  /** Takes out every pocket that the start does not lead to. */
  private reach(start: Point): void {
    const first = this.nearest(start.x, start.z)
    if (first < 0) return
    const on = new Uint8Array(this.room.length)
    const todo = [first]
    on[first] = 1
    while (todo.length) {
      const c = todo.pop()!
      const i = c % this.wide
      for (const o of [i > 0 ? c - 1 : -1, i < this.wide - 1 ? c + 1 : -1, c - this.wide, c + this.wide]) {
        if (o < 0 || o >= on.length || on[o] || !this.room[o]) continue
        on[o] = 1
        todo.push(o)
      }
    }
    for (let c = 0; c < on.length; c++) if (!on[c]) this.room[c] = 0
  }

  private at(x: number, z: number): number {
    const i = Math.floor((x - this.area.minX) / GRID.cell)
    const j = Math.floor((z - this.area.minZ) / GRID.cell)
    return i < 0 || j < 0 || i >= this.wide || j >= this.deep ? -1 : j * this.wide + i
  }

  private middle(c: number): Point {
    return { x: this.area.minX + ((c % this.wide) + 0.5) * GRID.cell, z: this.area.minZ + (Math.floor(c / this.wide) + 0.5) * GRID.cell }
  }

  /** Metres of room there, 0 where nobody can be. */
  roomAt(x: number, z: number): number {
    const c = this.at(x, z)
    return c < 0 ? 0 : this.room[c]
  }

  free(x: number, z: number): boolean {
    return this.roomAt(x, z) > 0
  }

  private nearest(x: number, z: number): number {
    const c = this.at(x, z)
    if (c >= 0 && this.room[c]) return c
    let best = -1
    let far = Infinity
    for (let k = 0; k < this.room.length; k++) {
      if (!this.room[k]) continue
      const p = this.middle(k)
      const d = (p.x - x) ** 2 + (p.z - z) ** 2
      if (d < far) {
        far = d
        best = k
      }
    }
    return best
  }

  /** The nearest ground somebody can stand on: the point itself if it is free. */
  nearestFree(x: number, z: number): Point | null {
    if (this.free(x, z)) return { x, z }
    const c = this.nearest(x, z)
    return c < 0 ? null : this.middle(c)
  }

  /** Can one walk there in a straight line. */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (GRID.cell * 0.4))
    for (let i = 1; i <= n; i++) if (!this.free(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false
    return true
  }

  /** The way there as corners [x, z, x, z, ...], the last one the goal; null if there is none. */
  path(ax: number, az: number, bx: number, bz: number): number[] | null {
    if (this.clear(ax, az, bx, bz)) return [bx, bz]
    const start = this.nearest(ax, az)
    const goal = this.at(bx, bz)
    if (start < 0 || goal < 0 || !this.room[goal]) return null
    const { cost, from, seen, wide } = this
    const turn = ++this.turn
    const gi = goal % wide
    const gj = Math.floor(goal / wide)
    const left = (c: number): number => {
      const i = Math.abs((c % wide) - gi)
      const j = Math.abs(Math.floor(c / wide) - gj)
      return Math.max(i, j) + 0.41 * Math.min(i, j)
    }
    this.heap.length = 0
    seen[start] = turn
    cost[start] = 0
    from[start] = -1
    this.push(start, left(start))
    let found = false
    while (this.heap.length) {
      const c = this.pop()
      if (c === goal) {
        found = true
        break
      }
      const i = c % wide
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= wide) continue
        const o = c + dj * wide + di
        if (o < 0 || o >= this.room.length || !this.room[o]) continue
        // (not through where two corners touch)
        if (di && dj && (!this.room[c + di] || !this.room[c + dj * wide])) continue
        // the middle of a street is nicer than its wall
        const k = cost[c] + (di && dj ? 1.41 : 1) * (1 + 0.5 * Math.max(0, 1.2 - this.room[o]))
        if (seen[o] === turn && k >= cost[o] - 1e-4) continue
        seen[o] = turn
        cost[o] = k
        from[o] = c
        this.push(o, k + left(o))
      }
    }
    if (!found) return null
    const cells: number[] = []
    for (let c = goal; c !== -1; c = from[c]) cells.push(c)
    cells.reverse()
    // pulled straight: from each corner to the furthest one in sight
    const out: number[] = []
    let x = ax
    let z = az
    for (let i = 0; i < cells.length - 1;) {
      let k = i + 1
      for (let j = Math.min(cells.length - 1, i + 40); j > k; j--) {
        const p = this.middle(cells[j])
        if (this.clear(x, z, p.x, p.z)) k = j
      }
      ;({ x, z } = this.middle(cells[k]))
      out.push(x, z)
      i = k
    }
    out.splice(-2, 2, bx, bz)
    return out
  }

  private push(c: number, rank: number): void {
    const { heap } = this
    this.rank[c] = rank
    let i = heap.push(c) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (this.rank[heap[up]] <= rank) break
      heap[i] = heap[up]
      i = up
    }
    heap[i] = c
  }

  private pop(): number {
    const { heap, rank } = this
    const top = heap[0]
    const last = heap.pop()!
    if (!heap.length) return top
    let i = 0
    for (;;) {
      let k = 2 * i + 1
      if (k >= heap.length) break
      if (k + 1 < heap.length && rank[heap[k + 1]] < rank[heap[k]]) k++
      if (rank[heap[k]] >= rank[last]) break
      heap[i] = heap[k]
      i = k
    }
    heap[i] = last
    return top
  }
}
