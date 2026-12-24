// Ways for soldiers between the yard, the wall walk and the field (pure): over the ground on a coarse grid round the
// buildings and through the gate, up or down whichever stair is shortest, and round the wall by its middle line.
import { RAMPART, type RampartSpace, type RampartStair } from './rampartWalkway.ts'

export interface WayPoint {
  x: number
  z: number
}

const ROUTE = { cell: 1, room: 0.5, margin: 34 } as const

export class RampartRoutes {
  private readonly space: RampartSpace
  private readonly minX: number
  private readonly minZ: number
  private readonly w: number
  private readonly h: number
  private open: Uint8Array
  private gateWas: boolean
  private readonly cost: Float32Array
  private readonly from: Int32Array

  constructor(space: RampartSpace) {
    this.space = space
    const o = space.plan.layout.walls.outer
    this.minX = o.minX - ROUTE.margin
    this.minZ = o.minZ - 12
    this.w = Math.ceil(o.maxX + ROUTE.margin - this.minX)
    this.h = Math.ceil(o.maxZ + ROUTE.margin * 1.6 - this.minZ)
    this.cost = new Float32Array(this.w * this.h)
    this.from = new Int32Array(this.w * this.h)
    this.gateWas = space.gateWay
    this.open = this.survey()
  }

  private survey(): Uint8Array {
    const open = new Uint8Array(this.w * this.h)
    for (let j = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++) {
        const x = this.minX + i + 0.5
        const z = this.minZ + j + 0.5
        // (a stair is climbed from its foot, not walked across)
        const stair = this.space.plan.stairs.some((s) => x > s.ramp.minX - 0.3 && x < s.ramp.maxX + 0.3 && z > s.ramp.minZ - 0.3 && z < s.ramp.maxZ + 0.3)
        open[j * this.w + i] = !stair && this.free(x, z) ? 1 : 0
      }
    return open
  }

  /** Buildings or the gate changed. */
  refresh(): void {
    this.gateWas = this.space.gateWay
    this.open = this.survey()
  }

  private free(x: number, z: number): boolean {
    const at = this.space.clearGround(x, z, ROUTE.room, this.space.gateWay)
    return Math.hypot(at.x - x, at.z - z) < 0.02
  }

  private cell(x: number, z: number): number {
    const i = Math.max(0, Math.min(this.w - 1, Math.floor(x - this.minX)))
    const j = Math.max(0, Math.min(this.h - 1, Math.floor(z - this.minZ)))
    if (this.open[j * this.w + i]) return j * this.w + i
    let best = -1
    let bestD = Infinity
    for (let b = Math.max(0, j - 4); b <= Math.min(this.h - 1, j + 4); b++)
      for (let a = Math.max(0, i - 4); a <= Math.min(this.w - 1, i + 4); a++) {
        const d = Math.hypot(this.minX + a + 0.5 - x, this.minZ + b + 0.5 - z)
        if (this.open[b * this.w + a] && d < bestD) {
          best = b * this.w + a
          bestD = d
        }
      }
    return best
  }

  private clearLine(a: WayPoint, b: WayPoint): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.ceil(d / 0.4)
    for (let i = 1; i < n; i++) {
      const c = Math.floor(a.z + ((b.z - a.z) * i) / n - this.minZ) * this.w + Math.floor(a.x + ((b.x - a.x) * i) / n - this.minX)
      if (!this.open[c]) return false
    }
    return true
  }

  /** Over the ground; null where no way leads (the gate is shut between them). */
  overGround(a: WayPoint, b: WayPoint): WayPoint[] | null {
    if (this.space.gateWay !== this.gateWas) this.refresh()
    const start = this.cell(a.x, a.z)
    const goal = this.cell(b.x, b.z)
    if (start < 0 || goal < 0) return null
    if (this.clearLine(a, b)) return [{ ...b }]
    const { w, h, cost, from, open } = this
    cost.fill(Infinity)
    from.fill(-1)
    const gi = goal % w
    const gj = (goal - gi) / w
    const guess = (c: number): number => {
      const dx = Math.abs((c % w) - gi)
      const dz = Math.abs(Math.floor(c / w) - gj)
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz)
    }
    const heap: [number, number][] = []
    const push = (f: number, c: number): void => {
      let i = heap.push([f, c]) - 1
      while (i > 0) {
        const p = (i - 1) >> 1
        if (heap[p][0] <= heap[i][0]) break
        ;[heap[p], heap[i]] = [heap[i], heap[p]]
        i = p
      }
    }
    const pop = (): [number, number] => {
      const top = heap[0]
      const last = heap.pop()!
      if (heap.length) {
        heap[0] = last
        for (let i = 0; ; ) {
          let k = i * 2 + 1
          if (k >= heap.length) break
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
          if (heap[i][0] <= heap[k][0]) break
          ;[heap[i], heap[k]] = [heap[k], heap[i]]
          i = k
        }
      }
      return top
    }
    cost[start] = 0
    push(guess(start), start)
    while (heap.length) {
      const [f, c] = pop()
      if (c === goal) break
      if (f > cost[c] + guess(c) + 1e-3) continue
      const i = c % w
      const j = (c - i) / w
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const a2 = i + di
          const b2 = j + dj
          if ((!di && !dj) || a2 < 0 || b2 < 0 || a2 >= w || b2 >= h) continue
          const to = b2 * w + a2
          if (!open[to] || (di && dj && (!open[j * w + a2] || !open[b2 * w + i]))) continue
          const g = cost[c] + (di && dj ? 1.414 : 1)
          if (g < cost[to] - 1e-4) {
            cost[to] = g
            from[to] = c
            push(g + guess(to), to)
          }
        }
    }
    if (from[goal] < 0 && goal !== start) return null
    const cells: WayPoint[] = [{ ...b }]
    for (let c = goal; c >= 0 && c !== start; c = from[c]) cells.push({ x: this.minX + (c % w) + 0.5, z: this.minZ + Math.floor(c / w) + 0.5 })
    cells.reverse()
    // pulled tight: the furthest point in a clear straight line, again and again
    const out: WayPoint[] = []
    let at = a
    for (let i = 0; i < cells.length; ) {
      let k = i
      while (k + 1 < cells.length && this.clearLine(at, cells[k + 1])) k++
      at = cells[k]
      out.push(at)
      i = k + 1
    }
    return out
  }

  /** Where on the walk's middle line a point is nearest to, as metres round it. */
  private ringAt(x: number, z: number): number {
    const { x: a, z: b } = this.space.plan.ring
    const cx = Math.max(-a, Math.min(a, x))
    const cz = Math.max(-b, Math.min(b, z))
    const gaps = [Math.abs(z - b), Math.abs(x - a), Math.abs(z + b), Math.abs(x + a)]
    const side = gaps.indexOf(Math.min(...gaps))
    if (side === 0) return cx + a
    if (side === 1) return 2 * a + (b - cz)
    if (side === 2) return 2 * a + 2 * b + (a - cx)
    return 4 * a + 2 * b + (cz + b)
  }

  private ringPoint(s: number): WayPoint {
    const { x: a, z: b } = this.space.plan.ring
    const all = 4 * (a + b)
    let t = ((s % all) + all) % all
    if (t <= 2 * a) return { x: t - a, z: b }
    t -= 2 * a
    if (t <= 2 * b) return { x: a, z: b - t }
    t -= 2 * b
    if (t <= 2 * a) return { x: a - t, z: -b }
    return { x: -a, z: t - 2 * a - b }
  }

  /** Metres along the wall walk, the short way (+ = the way the corners are listed). */
  private ringWay(a: WayPoint, b: WayPoint): number {
    const all = 4 * (this.space.plan.ring.x + this.space.plan.ring.z)
    const d = (((this.ringAt(b.x, b.z) - this.ringAt(a.x, a.z)) % all) + all) % all
    return d > all / 2 ? d - all : d
  }

  /** Along the wall walk. */
  alongWall(a: WayPoint, b: WayPoint): WayPoint[] {
    const { x: rx, z: rz } = this.space.plan.ring
    const s0 = this.ringAt(a.x, a.z)
    const way = this.ringWay(a, b)
    const out: WayPoint[] = [this.ringPoint(s0)]
    const corners = [0, 2 * rx, 2 * rx + 2 * rz, 4 * rx + 2 * rz, 4 * (rx + rz)]
    const all = 4 * (rx + rz)
    const passed: number[] = []
    for (const c of corners) for (const k of [-all, 0, all]) {
      const d = c + k - s0
      if (way > 0 ? d > 0.01 && d < way - 0.01 : d < -0.01 && d > way + 0.01) passed.push(d)
    }
    passed.sort((p, q) => (way > 0 ? p - q : q - p))
    for (const d of passed) out.push(this.ringPoint(s0 + d))
    out.push(this.ringPoint(s0 + way), { x: b.x, z: b.z })
    return out
  }

  /** From feet at `from` to a post; `up`: it is on the wall. Null where no way leads. */
  route(from: { x: number; y: number; z: number }, to: { x: number; z: number; up: boolean }): WayPoint[] | null {
    const { stairs, height } = this.space.plan
    const on = stairs.find((s) => from.y > 0.3 && from.y < height - 0.3 && inside(s, from.x, from.z))
    const isUp = from.y > height - RAMPART.step
    if (on) {
      const rest = this.route(to.up ? on.top : on.foot, to)
      return rest && [to.up ? on.top : on.foot, ...rest]
    }
    if (isUp === to.up) return to.up ? this.alongWall(from, to) : this.overGround(from, to)
    const cost = (s: RampartStair): number => {
      const up = isUp ? from : to
      const low = isUp ? to : from
      return Math.abs(this.ringWay(up, s.join)) + Math.hypot(low.x - s.foot.x, low.z - s.foot.z)
    }
    for (const s of [...stairs].sort((a, b) => cost(a) - cost(b))) {
      if (to.up) {
        const low = this.overGround(from, s.foot)
        if (low) return [...low, s.top, s.join, ...this.alongWall(s.join, to)]
      } else {
        const low = this.overGround(s.foot, to)
        if (low) return [...this.alongWall(from, s.join), s.top, s.foot, ...low]
      }
    }
    return null
  }
}

const inside = (s: RampartStair, x: number, z: number): boolean => x >= s.ramp.minX && x <= s.ramp.maxX && z >= s.ramp.minZ && z <= s.ramp.maxZ
