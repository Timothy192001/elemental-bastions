// Where one can walk in a city, and the way from anywhere to a place (pure). One field of distances a place, made
// once: from then on the way there is read off it from wherever the player stands. Streets are cheaper than grass,
// so ways keep to them.
import { boundsOf, distanceToPolygon, distanceToSegment, inPolygon, type Point, type Polygon } from '../../layout/index.ts'
import type { CityMap } from './map.ts'

export const GRID = {
  /** Most cells along a side, and the smallest cell (m). */
  most: 290,
  cell: 1,
  /** A walker's half width (m); a share of the cell is kept clear on top of it. */
  body: 0.45,
  slack: 0.4,
} as const

/** What a step costs, straight and diagonal, on a street and off it. */
const STREET = [10, 14] as const
const GRASS = [13, 18] as const
const MOST_COST = 18
const NEVER = 0x7fffffff

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

export type DistanceField = Int32Array

export class WalkGrid {
  readonly cell: number
  /** Cells along a side. */
  readonly n: number
  private readonly half: number
  private readonly spawn: Point
  private readonly shut: Uint8Array
  private readonly street: Uint8Array
  /** Cells one can walk to from where the player arrives. */
  private reached: Uint8Array

  constructor(map: CityMap) {
    this.spawn = map.spawn
    this.half = map.half + GRID.cell
    this.cell = Math.max(GRID.cell, (this.half * 2) / GRID.most)
    this.n = Math.ceil((this.half * 2) / this.cell)
    this.shut = new Uint8Array(this.n * this.n)
    this.street = new Uint8Array(this.n * this.n)
    const clear = GRID.body + this.cell * GRID.slack
    for (const s of map.solids) this.mark(this.shut, s, clear)
    for (let i = 0; i < this.shut.length; i++) {
      if (!inPolygon(map.outline, this.midX(i), this.midZ(i))) this.shut[i] = 1
    }
    for (const c of map.courts) this.mark(this.street, c, 0)
    for (const r of map.roads) {
      if (r.area) this.mark(this.street, r.area, 0)
      if (r.loop) this.markLoop(this.street, r.loop, r.width / 2)
    }
    this.reached = this.flood()
  }

  private midX = (i: number): number => ((i % this.n) + 0.5) * this.cell - this.half
  private midZ = (i: number): number => (Math.floor(i / this.n) + 0.5) * this.cell - this.half
  private column = (v: number): number => Math.floor((v + this.half) / this.cell)

  private cellAt(x: number, z: number): number {
    const i = this.column(x)
    const j = this.column(z)
    return i >= 0 && j >= 0 && i < this.n && j < this.n ? j * this.n + i : -1
  }

  private each(area: Polygon, pad: number, visit: (i: number, x: number, z: number) => void): void {
    const b = boundsOf(area)
    const lo = (v: number): number => Math.max(0, this.column(v - pad))
    const hi = (v: number): number => Math.min(this.n - 1, this.column(v + pad))
    for (let j = lo(b.minZ); j <= hi(b.maxZ); j++) {
      for (let i = lo(b.minX); i <= hi(b.maxX); i++) {
        const at = j * this.n + i
        visit(at, this.midX(at), this.midZ(at))
      }
    }
  }

  private mark(into: Uint8Array, area: Polygon, pad: number): void {
    this.each(area, pad, (i, x, z) => {
      if (!into[i] && distanceToPolygon(area, x, z) <= pad) into[i] = 1
    })
  }

  private markLoop(into: Uint8Array, loop: Polygon, pad: number): void {
    loop.forEach((a, k) => {
      const b = loop[(k + 1) % loop.length]
      this.each([a, b], pad, (i, x, z) => {
        if (!into[i] && distanceToSegment(a, b, x, z) <= pad) into[i] = 1
      })
    })
  }

  private flood(): Uint8Array {
    const seen = new Uint8Array(this.shut.length)
    const start = this.search(this.spawn.x, this.spawn.z, (i) => !this.shut[i])
    if (start < 0) return seen
    const queue = [start]
    seen[start] = 1
    for (let q = 0; q < queue.length; q++) {
      this.neighbours(queue[q], (to) => {
        if (!seen[to]) {
          seen[to] = 1
          queue.push(to)
        }
      })
    }
    return seen
  }

  /** The cells one step away. No step cuts a corner. */
  private neighbours(i: number, visit: (to: number, diagonal: boolean) => void): void {
    const { n, shut } = this
    const cx = i % n
    const cz = (i - cx) / n
    for (const [dx, dz] of STEPS) {
      const x = cx + dx
      const z = cz + dz
      if (x < 0 || z < 0 || x >= n || z >= n) continue
      const to = z * n + x
      if (shut[to]) continue
      const diagonal = dx !== 0 && dz !== 0
      if (diagonal && (shut[cz * n + x] || shut[z * n + cx])) continue
      visit(to, diagonal)
    }
  }

  /** The cell nearest a point that passes, looked for in growing squares; -1 when there is none. */
  private search(x: number, z: number, ok: (i: number) => boolean): number {
    const clampIn = (v: number): number => Math.max(0, Math.min(this.n - 1, this.column(v)))
    const cx = clampIn(x)
    const cz = clampIn(z)
    let best = -1
    let bestD = Infinity
    for (let r = 0; r < this.n; r++) {
      // Squares grow by cells, distances are round: look a little further once something is found.
      if (best >= 0 && (r - 1) * this.cell > bestD) break
      for (let j = cz - r; j <= cz + r; j++) {
        if (j < 0 || j >= this.n) continue
        const rim = j === cz - r || j === cz + r
        for (let i = cx - r; i <= cx + r; i += rim ? 1 : Math.max(1, r * 2)) {
          if (i < 0 || i >= this.n) continue
          const at = j * this.n + i
          if (!ok(at)) continue
          const d = Math.hypot(this.midX(at) - x, this.midZ(at) - z)
          if (d < bestD) {
            best = at
            bestD = d
          }
        }
      }
    }
    return best
  }

  /** Whether the player can get to this very spot. */
  canReach(x: number, z: number): boolean {
    const i = this.cellAt(x, z)
    return i >= 0 && this.reached[i] === 1
  }

  onStreet(x: number, z: number): boolean {
    const i = this.cellAt(x, z)
    return i >= 0 && this.street[i] === 1
  }

  /** The spot itself where one can walk to it, else the nearest one can. Null in a city with no room at all. */
  nearest(x: number, z: number): Point | null {
    if (this.canReach(x, z)) return { x, z }
    const i = this.search(x, z, (at) => this.reached[at] === 1)
    return i < 0 ? null : { x: this.midX(i), z: this.midZ(i) }
  }

  /** Puts small round things in the way. Every field made before is out of date after it. */
  block(spots: readonly Point[], radius: number): void {
    for (const s of spots) this.mark(this.shut, [s, s, s], radius + GRID.body)
    this.reached = this.flood()
  }

  /** The cost to every cell from a goal: a bucket queue, since steps cost small whole numbers. */
  field(goal: Point): DistanceField {
    const far = new Int32Array(this.shut.length).fill(NEVER)
    const start = this.search(goal.x, goal.z, (i) => this.reached[i] === 1)
    if (start < 0) return far
    const buckets: number[][] = Array.from({ length: MOST_COST + 1 }, () => [])
    far[start] = 0
    buckets[0].push(start)
    let left = 1
    for (let cost = 0; left > 0; cost++) {
      const bucket = buckets[cost % buckets.length]
      while (bucket.length) {
        const i = bucket.pop() as number
        left--
        if (far[i] !== cost) continue
        this.neighbours(i, (to, diagonal) => {
          const c = cost + this.stepCost(i, to, diagonal)
          if (c < far[to]) {
            far[to] = c
            buckets[c % buckets.length].push(to)
            left++
          }
        })
      }
    }
    return far
  }

  private stepCost(a: number, b: number, diagonal: boolean): number {
    return (this.street[a] && this.street[b] ? STREET : GRASS)[diagonal ? 1 : 0]
  }

  /** What the straight line from a to b costs, in the field's own measure; Infinity where something is in the way. */
  private lineCost(a: Point, b: Point): number {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(1, Math.ceil(len / (this.cell / 2)))
    let cost = 0
    for (let s = 0; s <= steps; s++) {
      const i = this.cellAt(a.x + ((b.x - a.x) * s) / steps, a.z + ((b.z - a.z) * s) / steps)
      if (i < 0 || this.shut[i]) return Infinity
      if (s > 0) cost += (this.street[i] ? STREET : GRASS)[0]
    }
    return (cost * len) / (steps * this.cell)
  }

  sees(a: Point, b: Point): boolean {
    return this.lineCost(a, b) < Infinity
  }

  /** The way from a spot to the field's goal, as few corners as it takes; empty when there is none. */
  route(field: DistanceField, from: Point, goal: Point): Point[] {
    let i = this.cellAt(from.x, from.z)
    if (i < 0 || !this.reached[i]) i = this.search(from.x, from.z, (at) => this.reached[at] === 1)
    if (i < 0 || field[i] === NEVER) return []
    const cells = [i]
    while (field[i] > 0) {
      let next = -1
      let best = Infinity
      this.neighbours(i, (to, diagonal) => {
        const c = field[to] + this.stepCost(i, to, diagonal)
        if (c < best) {
          best = c
          next = to
        }
      })
      if (next < 0 || field[next] >= field[i]) return []
      i = next
      cells.push(i)
    }
    const at = (k: number): Point => ({ x: this.midX(cells[k]), z: this.midZ(cells[k]) })
    const out: Point[] = [{ x: from.x, z: from.z }]
    // Straight on for as long as the straight line is no dearer than the way round.
    let anchor = 0
    while (anchor < cells.length - 1) {
      let to = anchor + 1
      while (to + 1 < cells.length && this.lineCost(at(anchor), at(to + 1)) <= (field[cells[anchor]] - field[cells[to + 1]]) * 1.03 + 4) to++
      anchor = to
      if (anchor < cells.length - 1) out.push(at(anchor))
    }
    out.push(this.nearest(goal.x, goal.z) ?? goal)
    return out
  }
}

export function routeLength(route: readonly Point[]): number {
  let len = 0
  for (let i = 1; i < route.length; i++) len += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z)
  return len
}

/** The way a route sets off: toward its point `ahead` metres along. */
export function headingAlong(route: readonly Point[], ahead: number): number {
  const a = route[0]
  let left = ahead
  for (let i = 1; i < route.length; i++) {
    const p = route[i - 1]
    const q = route[i]
    const len = Math.hypot(q.x - p.x, q.z - p.z)
    if (len >= left || i === route.length - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 1
      return Math.atan2(p.x + (q.x - p.x) * t - a.x, p.z + (q.z - p.z) * t - a.z)
    }
    left -= len
  }
  return 0
}
