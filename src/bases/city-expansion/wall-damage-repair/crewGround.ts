// The yard inside the walls as repair crews walk it: one-metre squares, the shortest way round what stands there. Pure.
import { distanceToPolygon, type BaseLayout, type Point, type Polygon, type Rect } from '../../layout/index.ts'

const BODY = 0.45

export class CrewGround {
  readonly bounds: Rect
  private readonly solids: readonly Polygon[]
  private readonly w: number
  private readonly h: number
  private readonly shut: Uint8Array

  constructor(bounds: Rect, solids: readonly Polygon[]) {
    this.bounds = bounds
    this.solids = solids
    this.w = Math.floor(bounds.maxX - bounds.minX)
    this.h = Math.floor(bounds.maxZ - bounds.minZ)
    this.shut = new Uint8Array(this.w * this.h)
    for (let i = 0; i < this.shut.length; i++) this.shut[i] = this.free(this.px(i), this.pz(i)) ? 0 : 1
  }

  /** Whether somebody can stand there. */
  free(x: number, z: number): boolean {
    const b = this.bounds
    return x >= b.minX + BODY && x <= b.maxX - BODY && z >= b.minZ + BODY && z <= b.maxZ - BODY && this.solids.every((s) => distanceToPolygon(s, x, z) >= BODY)
  }

  /** The way from a to b, without a; b moves to the nearest free ground if it is taken. Null when there is none. */
  route(a: Point, b: Point): Point[] | null {
    const start = this.cell(a), goal = this.cell(b)
    if (start < 0 || goal < 0) return null
    const { w, h } = this
    const end: Point = this.free(b.x, b.z) ? { x: b.x, z: b.z } : { x: this.px(goal), z: this.pz(goal) }
    if (this.clear(a, end)) return [end]
    const cost = new Float32Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h)
    const gx = goal % w, gz = (goal / w) | 0
    const guess = (i: number): number => Math.hypot((i % w) - gx, ((i / w) | 0) - gz)
    // a small heap of [estimate, square]
    const heap: [number, number][] = [[guess(start), start]]
    const push = (e: [number, number]): void => {
      let i = heap.push(e) - 1
      while (i > 0) {
        const up = (i - 1) >> 1
        if (heap[up][0] <= heap[i][0]) break
        ;[heap[up], heap[i]] = [heap[i], heap[up]]
        i = up
      }
    }
    const pop = (): number => {
      const top = heap[0][1], tail = heap.pop() as [number, number]
      if (heap.length) {
        heap[0] = tail
        for (let i = 0; ; ) {
          let k = i * 2 + 1
          if (k >= heap.length) break
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++
          if (heap[i][0] <= heap[k][0]) break
          ;[heap[k], heap[i]] = [heap[i], heap[k]]
          i = k
        }
      }
      return top
    }
    cost[start] = 0
    while (heap.length) {
      const i = pop()
      if (i === goal) break
      if (done[i]) continue
      done[i] = 1
      const x = i % w, z = (i / w) | 0
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz
          if ((!dx && !dz) || nx < 0 || nz < 0 || nx >= w || nz >= h) continue
          const n = nz * w + nx
          // (never through a corner)
          if (this.shut[n] || this.shut[z * w + nx] || this.shut[nz * w + x]) continue
          const c = cost[i] + (dx && dz ? Math.SQRT2 : 1)
          if (c >= cost[n]) continue
          cost[n] = c
          came[n] = i
          push([c + guess(n), n])
        }
    }
    if (goal !== start && came[goal] < 0) return null
    const way: Point[] = [end]
    for (let i = came[goal]; i >= 0 && i !== start; i = came[i]) way.push({ x: this.px(i), z: this.pz(i) })
    way.push({ x: this.px(start), z: this.pz(start) })
    way.reverse()
    // pulled straight wherever the next points can be seen
    const out: Point[] = []
    let from: Point = a
    for (let i = 0; i < way.length; ) {
      let k = i
      for (let j = way.length - 1; j > i; j--)
        if (this.clear(from, way[j])) {
          k = j
          break
        }
      from = way[k]
      out.push(from)
      i = k + 1
    }
    return out
  }

  private clear(a: Point, b: Point): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3)
    for (let i = 1; i <= n; i++) if (!this.free(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false
    return true
  }

  private px(i: number): number {
    return this.bounds.minX + (i % this.w) + 0.5
  }

  private pz(i: number): number {
    return this.bounds.minZ + ((i / this.w) | 0) + 0.5
  }

  /** The nearest free square to a point, -1 in a yard that is all solid. */
  private cell(p: Point): number {
    let best = -1, near = Infinity
    for (let i = 0; i < this.shut.length; i++) {
      if (this.shut[i]) continue
      const d = (this.px(i) - p.x) ** 2 + (this.pz(i) - p.z) ** 2
      if (d < near) {
        near = d
        best = i
      }
    }
    return best
  }
}

/** A starter base's yard, and the doors its crews live behind. `turned` = the siege's frame, the base half round. */
export function yardOf(layout: BaseLayout, turned = false): { ground: CrewGround; homes: Point[] } {
  const k = turned ? -1 : 1
  const at = (p: Point): Point => ({ x: p.x * k, z: p.z * k })
  const { minX, maxX, minZ, maxZ } = layout.walls.inner
  const bounds = turned ? { minX: -maxX, maxX: -minX, minZ: -maxZ, maxZ: -minZ } : layout.walls.inner
  const doors = ['smithy-door', 'citadel-door'].flatMap((id) => layout.interactions.filter((i) => i.id === id))
  const trainer = layout.npcs.filter((n) => n.role === 'trainer')
  return {
    ground: new CrewGround(bounds, layout.solids.map((s) => s.area.map(at))),
    homes: [...doors, ...trainer].map(at),
  }
}
