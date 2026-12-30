// Which way round something on the siege field a running hero goes. Pure: no Three.js, no page, nothing allocated per tick.
//
// The game stops a fighter at a circle by taking away the part of the speed that points into it. Stakes, sandbags and
// boulders are rows of circles: between two of them nothing is left of the speed, and the hero runs on the spot. Here the
// run is turned before that, toward the nearer end, for as long as the thing is in the way.
import type { Circle } from '../../game/sim.ts'

export const ROUND = {
  /** the hero's own radius (`STAT.playerRadius`; the test compares) */
  body: 0.55,
  /** the game takes speed away from this far off a solid (m, `slideVelocity`); the way round keeps this much more */
  feel: 0.45,
  spare: 0.05,
  /** in the way: a straight run comes nearer to it than this (m); once on the way round, until it would pass this far off */
  hit: 0.05,
  past: 0.3,
  /** how far ahead is looked: seconds of the run, and no less or more than this (m) */
  ahead: 0.5,
  least: 1.4,
  most: 5,
  /** solids with less room between them than this over the hero's own width (m) are one thing */
  gap: 0.1,
  /** the end of a thing is no further off than this (m), or it is a wall: that is where a run ends, as before. It goes on
   *  beyond that if something of it out there is within `on` (rad) of the way round what is near */
  end: 13,
  on: 0.45,
  /** what is no further than this (m) is looked at */
  reach: 18,
  /** no further from the way the stick points than this (rad): beyond it the hero stops, as before */
  turn: 1.9,
  /** the side once taken is kept unless the other is this much shorter (rad) */
  keep: 0.5,
  /** how fast the run is turned (rad/s) */
  rate: 9,
  /** slower than this the stick asks for nothing (m/s) */
  slow: 0.3,
} as const

const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a)

/** Something solid that is there to be struck: nobody is led round it. */
export interface Mark { x: number; z: number; r: number }

/** What is solid now, sorted into things: circles too close together to walk between belong to one. */
export class Things {
  readonly n: number
  readonly x: Float64Array
  readonly z: Float64Array
  readonly r: Float64Array
  /** which thing a circle is of, and whether it is there to be struck */
  readonly of: Int32Array
  readonly mark: Uint8Array

  constructor(circles: readonly Circle[], marks: readonly Mark[] = []) {
    const n = (this.n = circles.length)
    this.x = Float64Array.from(circles, (c) => c.x)
    this.z = Float64Array.from(circles, (c) => c.z)
    this.r = Float64Array.from(circles, (c) => c.r)
    const { x, z, r } = this
    const of = (this.of = Int32Array.from(circles, (_, i) => i))
    this.mark = new Uint8Array(n)
    const top = (i: number): number => {
      while (of[i] !== i) i = of[i] = of[of[i]]
      return i
    }
    const room = 2 * ROUND.body + ROUND.gap
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const reach = r[i] + r[j] + room
      const dx = x[i] - x[j]
      const dz = z[i] - z[j]
      if (dx * dx + dz * dz < reach * reach) of[top(i)] = top(j)
    }
    for (let i = 0; i < n; i++) {
      of[i] = top(i)
      for (const m of marks) if (Math.hypot(m.x - x[i], m.z - z[i]) < r[i] + m.r) this.mark[i] = 1
    }
  }
}

/** The hero's way round what is in front of them. */
export class WayRound {
  /** on the way round something now, and which way the run goes (yaw) */
  on = false
  way = 0
  private side = 0
  private things: Things | null = null
  private readonly near = new Int32Array(512)
  private readonly met = new Int32Array(8)
  private count = 0

  clear(): void {
    this.on = false
    this.side = 0
  }

  /**
   * One tick. The hero stands at (x, z), runs along `run` (yaw) at `speed` m/s and wants to go along `want` (yaw).
   * True: the run is to go along `way` instead.
   */
  step(t: Things, x: number, z: number, run: number, want: number, speed: number, dt: number): boolean {
    if (t !== this.things) {
      this.things = t
      this.clear()
    }
    const look = Math.min(ROUND.most, Math.max(ROUND.least, speed * ROUND.ahead))
    this.gather(t, x, z)
    const hit = this.count ? this.ahead(t, x, z, want, ROUND.body + (this.on ? ROUND.past : ROUND.hit), look) : -1
    if (hit < 0 || t.mark[hit]) return this.end()
    const left = this.edge(t, x, z, want, t.of[hit], 1)
    const right = this.edge(t, x, z, want, t.of[hit], -1)
    const l = left - (this.side > 0 ? ROUND.keep : 0)
    const r = right - (this.side < 0 ? ROUND.keep : 0)
    const side = l <= r ? 1 : -1
    const off = side > 0 ? left : right
    if (off > ROUND.turn) return this.end()
    if (!this.on) this.way = run
    this.on = true
    this.side = side
    const gap = wrap(want + side * off - this.way)
    const most = ROUND.rate * dt
    this.way = wrap(this.way + Math.max(-most, Math.min(most, gap)))
    return true
  }

  private end(): false {
    this.clear()
    return false
  }

  /** The solids round here, into `near`. */
  private gather(t: Things, x: number, z: number): void {
    let k = 0
    for (let i = 0; i < t.n && k < this.near.length; i++) {
      const dx = t.x[i] - x
      if (dx > ROUND.reach || dx < -ROUND.reach) continue
      const dz = t.z[i] - z
      if (dx * dx + dz * dz < ROUND.reach * ROUND.reach) this.near[k++] = i
    }
    this.count = k
  }

  /** The first solid that a body this wide meets within `far` metres along `yaw`, or -1. */
  private ahead(t: Things, x: number, z: number, yaw: number, wide: number, far: number): number {
    const sx = Math.sin(yaw)
    const sz = Math.cos(yaw)
    let best = -1
    let least = far
    for (let k = 0; k < this.count; k++) {
      const i = this.near[k]
      const dx = t.x[i] - x
      const dz = t.z[i] - z
      const along = dx * sx + dz * sz
      if (along <= 0) continue
      const reach = t.r[i] + wide
      const past = dx * dx + dz * dz - along * along
      if (past >= reach * reach) continue
      const d = along - Math.sqrt(reach * reach - past)
      if (d < least) {
        least = d
        best = i
      }
    }
    return best
  }

  /** How far (rad) the run has to turn to that side (1 left, -1 right) to clear `thing`, and what else is in the way there. */
  private edge(t: Things, x: number, z: number, want: number, thing: number, side: number): number {
    const { met } = this
    met[0] = thing
    let n = 1
    let off = this.clears(t, x, z, want, thing, side)
    while (off <= ROUND.turn) {
      const i = this.ahead(t, x, z, want + side * off, ROUND.body, ROUND.most)
      if (i < 0) return off
      const other = t.of[i]
      let known = false
      for (let k = 0; k < n; k++) if (met[k] === other) known = true
      // (it is itself in the way of the way round it: a hollow, and no way out on this side)
      if (known || n === met.length) return Infinity
      met[n++] = other
      off = Math.max(off, this.clears(t, x, z, want, other, side))
    }
    return Infinity
  }

  private clears(t: Things, x: number, z: number, want: number, thing: number, side: number): number {
    let off = 0
    let far = 0
    for (let k = 0; k < this.count; k++) {
      const i = this.near[k]
      if (t.of[i] !== thing) continue
      const dx = t.x[i] - x
      const dz = t.z[i] - z
      const d = Math.sqrt(dx * dx + dz * dz)
      const reach = t.r[i] + ROUND.body + ROUND.feel + ROUND.spare
      const turn = side * wrap(Math.atan2(dx, dz) - want) + (d <= reach ? Math.PI / 2 : Math.asin(reach / d))
      if (d > ROUND.end) far = Math.max(far, turn)
      off = Math.max(off, turn)
    }
    // (it goes on out there about where the run would have to go: no end to be seen)
    return far > off - ROUND.on ? Infinity : off
  }
}
