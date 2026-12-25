// What a charged move lets go besides itself, on its way (pure). There is one at a time, always the same object: nothing is
// made while it runs.
import type { ChargeElement } from '../../game/hold-charge.ts'
import { TECHNIQUES, strength } from './rules.ts'
import type { Body } from './seam.ts'

/** The field it runs over. */
export interface Ways {
  readonly me: Body | null
  readonly bodies: readonly Body[]
  /** how much of the way from a to b is free, 0..1; under 1 it ends there */
  free(r: Release, ax: number, az: number, bx: number, bz: number): number
  hit(r: Release, to: Body, dirX: number, dirZ: number): void
  began(r: Release): void
  ended(r: Release): void
}

/** A front begins this far ahead of the feet, and its first step also takes in whoever stands closer than that (m). */
const AHEAD = 0.9
/** Where a boulder comes down with nobody to aim at, and never nearer than this (m); how high it starts. */
const NOBODY = 4
const NEAREST = 1.8
export const DROP = 4.2

export class Release {
  on = false
  el: ChargeElement = 'stone'
  /** its strength, 0.45..1 */
  k = 0
  x = 0
  y = 0
  z = 0
  yaw = 0
  /** seconds on its way, and metres */
  t = 0
  gone = 0
  /** how many it has struck */
  struck = 0
  private readonly met = new Set<number>()

  get fall(): boolean { return TECHNIQUES[this.el].way === 'fall' }
  get half(): number { return TECHNIQUES[this.el].half * (0.75 + 0.25 * this.k) }
  get damage(): number { return TECHNIQUES[this.el].damage * this.k }
  get knock(): number { return TECHNIQUES[this.el].knock * this.k }
  get launch(): number { return TECHNIQUES[this.el].launch * this.k }
  get soak(): boolean { return TECHNIQUES[this.el].soak }

  /** False: the charge was too small. `far`: how far off the foe is, or -1. */
  begin(ways: Ways, el: ChargeElement, level: number, yaw: number, far: number): boolean {
    const { me } = ways
    const k = strength(level)
    if (!me || k <= 0) return false
    const o = TECHNIQUES[el]
    this.on = true
    this.el = el
    this.k = k
    this.yaw = yaw
    this.t = this.gone = this.struck = 0
    this.met.clear()
    let ahead = AHEAD
    if (o.way === 'fall') {
      ahead = Math.min(o.range, Math.max(NEAREST, far < 0 ? NOBODY : far))
      // (not behind a wall: it comes down on this side of it)
      ahead *= ways.free(this, me.x, me.z, me.x + Math.sin(yaw) * ahead, me.z + Math.cos(yaw) * ahead)
    }
    this.x = me.x + Math.sin(yaw) * ahead
    this.z = me.z + Math.cos(yaw) * ahead
    this.y = o.way === 'fall' ? DROP : me.y + 1.15
    ways.began(this)
    return true
  }

  step(dt: number, ways: Ways): void {
    if (!this.on || !(dt > 0)) return
    const { me } = ways
    if (!me) return this.stop()
    this.t += dt
    if (this.fall) this.drop(ways, me)
    else this.run(dt, ways, me)
  }

  stop(): void {
    this.on = false
  }

  private run(dt: number, ways: Ways, me: Body): void {
    const o = TECHNIQUES[this.el]
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    const want = Math.min(o.speed * dt, o.range - this.gone)
    const free = ways.free(this, this.x, this.z, this.x + sin * want, this.z + cos * want)
    const go = want * free
    const back = this.gone > 0 ? 0 : AHEAD
    const half = this.half
    for (const b of ways.bodies) {
      if (!b.alive || b.immune || b.side === me.side || this.met.has(b.id) || b.y > o.high) continue
      const dx = b.x - this.x
      const dz = b.z - this.z
      const along = dx * sin + dz * cos
      if (along < -back - b.r || along > go + b.r || Math.abs(dx * cos - dz * sin) > half + b.r) continue
      this.met.add(b.id)
      this.struck++
      ways.hit(this, b, sin, cos)
    }
    this.x += sin * go
    this.z += cos * go
    this.gone += go
    if (free < 1 || this.gone >= o.range - 1e-6) {
      this.on = false
      ways.ended(this)
    }
  }

  private drop(ways: Ways, me: Body): void {
    const o = TECHNIQUES[this.el]
    const u = Math.min(1, this.t / o.speed)
    this.y = DROP * (1 - u * u)
    if (u < 1) return
    this.on = false
    for (const b of ways.bodies) {
      if (!b.alive || b.immune || b.side === me.side || b.y > o.high) continue
      const dx = b.x - this.x
      const dz = b.z - this.z
      const d = Math.hypot(dx, dz)
      if (d > this.half + b.r) continue
      this.struck++
      // away from where it came down, but nobody is thrown at the hero: whoever stands on this side of it goes back too
      const hx = b.x - me.x
      const hz = b.z - me.z
      const h = Math.hypot(hx, hz)
      if (d > 0.4 && dx * hx + dz * hz >= 0) ways.hit(this, b, dx / d, dz / d)
      else if (h > 0.1) ways.hit(this, b, hx / h, hz / h)
      else ways.hit(this, b, Math.sin(this.yaw), Math.cos(this.yaw))
    }
    ways.ended(this)
  }
}
