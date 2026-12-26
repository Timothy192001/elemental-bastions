// Sparks and ground rings in one buffer (pure: no three.js). A new one writes its own place; flight, growth and fade are
// worked out on the graphics card from one clock, so a frame in which nothing lands uploads nothing.
import { makeRng } from '../../bases/core/index.ts'
import { RING, SPRAY, type Blow } from './rules.ts'

/** Rings lie in the first places, so they are drawn under the sparks. */
export const RINGS = 14
export const SPARKS = 112
export const PLACES = RINGS + SPARKS
/** from x y z, born; speed (a ring: the ground's normal) x y z, life; kind 0 spark / 1 ring, faction, size, chance */
export const STRIDE = 12

export class Pool {
  readonly data = new Float32Array(PLACES * STRIDE)
  /** the clock (s); starts over whenever nothing is left, so it never grows coarse */
  now = 0
  /** places written since they were last uploaded: from, to (none: from > to) */
  from = PLACES
  to = -1
  readonly made = { sparks: 0, rings: 0 }
  private ends = 0
  private ring = 0
  private spark = 0
  private readonly rnd = makeRng(7919)

  get live(): boolean {
    return this.now < this.ends
  }

  step(dt: number): void {
    if (!this.live) return
    this.now += dt
    if (!this.live) this.clear()
  }

  clear(): void {
    this.data.fill(0)
    this.now = this.ends = this.ring = this.spark = 0
    this.from = 0
    this.to = PLACES - 1
  }

  private write(i: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, kind: number, look: number, size: number): void {
    const { data } = this
    const o = i * STRIDE
    data[o] = x
    data[o + 1] = y
    data[o + 2] = z
    data[o + 3] = this.now
    data[o + 4] = vx
    data[o + 5] = vy
    data[o + 6] = vz
    data[o + 7] = life
    data[o + 8] = kind
    data[o + 9] = look
    data[o + 10] = size
    data[o + 11] = this.rnd()
    this.ends = Math.max(this.ends, this.now + life)
    this.from = Math.min(this.from, i)
    this.to = Math.max(this.to, i)
  }

  /** Sparks off a blow at (x, y, z) that went along (dx, dz), a unit vector: an evenly filled fan about its way. */
  burst(look: number, blow: Blow, x: number, y: number, z: number, dx: number, dz: number, share: number): void {
    const { n, speed, spread, life, size } = SPRAY[blow]
    const { rnd } = this
    const many = Math.max(2, Math.round(n * share))
    for (let i = 0; i < many; i++) {
      const a = ((i + rnd()) / many) * 2 * spread - spread
      const v = speed * (0.55 + 0.6 * rnd())
      const s = Math.sin(a)
      const c = Math.cos(a)
      this.write(RINGS + this.spark, x, y, z, (dx * c - dz * s) * v, v * (rnd() * 0.7 - 0.12), (dz * c + dx * s) * v, life * (0.7 + 0.5 * rnd()), 0, look, size)
      this.spark = (this.spark + 1) % SPARKS
      this.made.sparks++
    }
  }

  /** Is there a young ring of this faction here already? */
  covered(look: number, x: number, z: number, r: number): boolean {
    const { data, now } = this
    const near = RING.near * r
    for (let o = 0; o < RINGS * STRIDE; o += STRIDE) {
      const dx = x - data[o]
      const dz = z - data[o + 2]
      if (data[o + 7] > 0 && data[o + 9] === look && now - data[o + 3] < RING.young && dx * dx + dz * dz < near * near) return true
    }
    return false
  }

  /** A ring `r` m in radius on the ground at (x, y, z), whose normal is (nx, ny, nz). */
  lay(look: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number): void {
    this.write(this.ring, x, y, z, nx, ny, nz, RING.life[look], 1, look, r)
    this.ring = (this.ring + 1) % RINGS
    this.made.rings++
  }
}
