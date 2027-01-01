// Walls, buildings, gates and stairs for a walker with a height, and for the camera behind them (pure). The sliding
// along walls is the base walker's own (walker/collide.ts); here it is decided what is in the way at the height the
// feet are at, what they stand on, and that nobody steps off a wall.
import { castLine, inside, pushOut, type Shape } from '../../walker/collide.ts'
import { SOLIDS, buildCitySolids, inRect, rampHeight, type CitySite, type CitySolid, type CitySolids, type Deck, type Ramp } from './citySolids.ts'

export const RESOLVE = {
  /** the walker's height: an arch higher than this over the feet is walked under (m) */
  tall: 1.9,
  /** nobody steps down further than this off a wall or a stair (m) */
  drop: 0.6,
  /** side of the cells the solids are sorted into (m) */
  cell: 6,
  /** how finely the slope of a stair is felt along a line of sight (m) */
  feel: 0.12,
} as const

export interface Vec {
  x: number
  y: number
  z: number
}

export class CityCollision {
  readonly parts: CitySolids
  private readonly cells = new Map<number, number[]>()
  /** stairs as plan shapes, to slide along their sides */
  private readonly sides: { ramp: Ramp; shape: Shape }[]
  private readonly seen: Uint32Array
  private stamp = 0

  constructor(site: CitySite) {
    this.parts = buildCitySolids(site)
    this.seen = new Uint32Array(this.parts.solids.length)
    this.sides = this.parts.ramps.map((ramp) => ({
      ramp,
      shape: { pts: [[ramp.minX, ramp.minZ], [ramp.maxX, ramp.minZ], [ramp.maxX, ramp.maxZ], [ramp.minX, ramp.maxZ]], side: 1, minX: ramp.minX, minZ: ramp.minZ, maxX: ramp.maxX, maxZ: ramp.maxZ, height: Infinity },
    }))
    this.parts.solids.forEach(({ shape }, i) => {
      this.eachCell(shape.minX, shape.minZ, shape.maxX, shape.maxZ, (key) => {
        const list = this.cells.get(key)
        if (list) list.push(i)
        else this.cells.set(key, [i])
      })
    })
  }

  private eachCell(x0: number, z0: number, x1: number, z1: number, f: (key: number) => void): void {
    const c = RESOLVE.cell
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let k = Math.floor(z0 / c); k <= Math.floor(z1 / c); k++) f(i * 4096 + k)
  }

  private near(x0: number, z0: number, x1: number, z1: number, f: (s: CitySolid) => void): void {
    const now = ++this.stamp
    this.eachCell(x0, z0, x1, z1, (key) => {
      for (const i of this.cells.get(key) ?? []) {
        if (this.seen[i] === now) continue
        this.seen[i] = now
        const s = this.parts.solids[i]
        const b = s.shape
        if ((!s.live || s.live.solid) && b.minX <= x1 && b.maxX >= x0 && b.minZ <= z1 && b.maxZ >= z0) f(s)
      }
    })
  }

  /** What stands in the way round `x, z` of somebody whose feet are at `floor`. */
  shapesAt(x: number, z: number, floor: number, reach: number): Shape[] {
    const out: Shape[] = []
    this.near(x - reach, z - reach, x + reach, z + reach, (s) => {
      const lo = s.live?.min.y ?? s.lo
      const over = s.live ? s.live.max.y - SOLIDS.step : s.over
      if (floor < over - 1e-3 && floor + RESOLVE.tall > lo) out.push(s.shape)
    })
    for (const { ramp, shape } of this.sides) {
      const px = Math.max(ramp.minX, Math.min(ramp.maxX, x))
      const pz = Math.max(ramp.minZ, Math.min(ramp.maxZ, z))
      // from its foot it is a way up; from the side, wherever it is higher than a step, a wall
      if (Math.hypot(px - x, pz - z) <= reach && rampHeight(ramp, px, pz) > floor + SOLIDS.step) out.push(shape)
    }
    return out
  }

  /** The height somebody at `floor` stands on at `x, z`: the highest thing no more than a step up. */
  surfaceAt(x: number, z: number, floor: number): number {
    let best = this.parts.groundAt(x, z)
    const most = floor + SOLIDS.step
    for (const d of this.parts.decks) if (d.y <= most && d.y > best && inRect(d, x, z)) best = d.y
    for (const r of this.parts.ramps) {
      if (!inRect(r, x, z)) continue
      const y = rampHeight(r, x, z)
      if (y <= most && y > best) best = y
    }
    return best
  }

  /** Room for a walker's feet on a wall or stair: nothing to fall down within `r`. */
  private footing(x: number, z: number, floor: number, r: number): boolean {
    const y = this.surfaceAt(x, z, floor)
    if (y < floor - RESOLVE.drop) return false
    const least = y - RESOLVE.drop
    return this.surfaceAt(x + r, z, y) >= least && this.surfaceAt(x - r, z, y) >= least && this.surfaceAt(x, z + r, y) >= least && this.surfaceAt(x, z - r, y) >= least
  }

  /** A step from `a` to `b` kept off the edges: along them if it can be, else not at all. */
  keepOn(a: { x: number; z: number }, b: { x: number; z: number }, floor: number, r: number): { x: number; z: number; held: 'none' | 'x' | 'z' | 'both' } {
    // on the ground, or over an edge already (put there from outside): free to go
    if (floor - this.parts.groundAt(b.x, b.z) <= RESOLVE.drop || this.footing(b.x, b.z, floor, r) || !this.footing(a.x, a.z, floor, r)) return { x: b.x, z: b.z, held: 'none' }
    if (this.footing(b.x, a.z, floor, r)) return { x: b.x, z: a.z, held: 'z' }
    if (this.footing(a.x, b.z, floor, r)) return { x: a.x, z: b.z, held: 'x' }
    return { x: a.x, z: a.z, held: 'both' }
  }

  /** Somebody put down at `x, z` from nowhere: on the ground, or on top of the wall that stands there. */
  settle(x: number, z: number, r: number): Vec {
    const ground = this.parts.groundAt(x, z)
    let y = ground
    const tops: (Deck | Ramp)[] = [...this.parts.decks, ...this.parts.ramps]
    for (const t of tops) if (inRect(t, x, z)) y = Math.max(y, 'y' in t ? t.y : rampHeight(t, x, z))
    const at = pushOut(this.shapesAt(x, z, y, r + 8), x, z, r)
    return { x: at.x, y: this.surfaceAt(at.x, at.z, y), z: at.z }
  }

  /** How far a line of sight runs from a point along the unit `d` before something solid (at most `most`). What it
   *  starts inside of does not count. */
  sight(from: Vec, d: Vec, most: number): number {
    const { x, y, z } = from
    let best = most
    const ex = x + d.x * most
    const ez = z + d.z * most
    const flat = Math.hypot(d.x, d.z)
    this.near(Math.min(x, ex), Math.min(z, ez), Math.max(x, ex), Math.max(z, ez), (s) => {
      if (!s.camera) return
      const lo = s.live?.min.y ?? s.lo
      const hi = s.live?.max.y ?? s.hi
      const over = inside(s.shape, x, z)
      if (over && y > lo && y < hi) return
      // through its top or its underside
      const cap = d.y < 0 && y >= hi ? hi : d.y > 0 && y <= lo ? lo : NaN
      const t = (cap - y) / d.y
      if (t >= 0 && t < best && inside(s.shape, x + d.x * t, z + d.z * t)) best = t
      if (over || flat < 1e-6) return
      // through its side: the first one, at the height the line has there
      const u = castLine([s.shape], x, z, d.x / flat, d.z / flat, best * flat) / flat
      const yu = y + d.y * u
      if (u < best && yu > lo && yu < hi) best = u
    })
    for (const { ramp } of this.sides) {
      if (inRect(ramp, x, z)) continue
      for (let t = 0; t < best; t += RESOLVE.feel) {
        const px = x + d.x * t
        const pz = z + d.z * t
        if (inRect(ramp, px, pz) && y + d.y * t < rampHeight(ramp, px, pz)) best = t
      }
    }
    return best
  }
}
