// Sparks and ground marks in one buffer (pure: no three.js). A new one writes its own place; flight, growth and fade are
// worked out on the graphics card from one clock, so a frame in which nothing lands uploads nothing.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { LOOK, MARK, SPRAY, type Blow } from './rules.ts'

/** Marks lie in the first places, so they are drawn under the sparks. */
export const MARKS = 16
export const SPARKS = 112
export const PLACES = MARKS + SPARKS
/** from x y z, born; speed (a mark: the ground's normal) x y z, life; kind 0 spark / 1 mark, faction, size, chance */
export const STRIDE = 12

export class Pool {
  readonly data = new Float32Array(PLACES * STRIDE)
  /** the clock (s); starts over whenever nothing is left, so it never grows coarse */
  now = 0
  /** places written since they were last uploaded: from, to (none: from > to) */
  from = PLACES
  to = -1
  readonly made = { sparks: 0, marks: 0 }
  private ends = 0
  private mark = 0
  private spark = 0
  private readonly rnd = makeRng(9173)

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
    this.now = this.ends = this.mark = this.spark = 0
    this.from = 0
    this.to = PLACES - 1
  }

  private write(i: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, kind: number, f: FactionId, size: number): void {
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
    data[o + 9] = LOOK[f]
    data[o + 10] = size
    data[o + 11] = this.rnd()
    this.ends = Math.max(this.ends, this.now + life)
    this.from = Math.min(this.from, i)
    this.to = Math.max(this.to, i)
  }

  /** Sparks off a blow at (x, y, z) that went along (dx, dz), a unit vector. */
  burst(f: FactionId, blow: Blow, x: number, y: number, z: number, dx: number, dz: number, share: number): void {
    const { n, speed, spread, life, size } = SPRAY[blow]
    const { rnd } = this
    const many = Math.max(2, Math.round(n * share))
    for (let i = 0; i < many; i++) {
      // a fan about the way of the blow, evenly filled, a little upward
      const a = ((i + rnd()) / many) * 2 * spread - spread
      const v = speed * (0.55 + 0.6 * rnd())
      const [s, c] = [Math.sin(a), Math.cos(a)]
      const vx = (dx * c - dz * s) * v
      const vz = (dz * c + dx * s) * v
      this.write(MARKS + this.spark, x, y, z, vx, v * (rnd() * 0.75 - 0.15), vz, life * (0.7 + 0.5 * rnd()), 0, f, size)
      this.spark = (this.spark + 1) % SPARKS
      this.made.sparks++
    }
  }

  /** Is there a young mark of this faction here already? */
  covered(f: FactionId, x: number, z: number): boolean {
    const { data, now } = this
    for (let o = 0; o < MARKS * STRIDE; o += STRIDE) {
      if (data[o + 7] > 0 && data[o + 9] === LOOK[f] && now - data[o + 3] < MARK.young && Math.hypot(x - data[o], z - data[o + 2]) < MARK.near) return true
    }
    return false
  }

  lay(f: FactionId, x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number): void {
    this.write(this.mark, x, y, z, nx, ny, nz, MARK.life[f], 1, f, r)
    this.mark = (this.mark + 1) % MARKS
    this.made.marks++
  }
}
