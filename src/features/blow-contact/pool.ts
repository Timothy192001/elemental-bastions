// Every piece in one buffer made up front (pure: no three.js). A new one writes its own place; how it flies and fades is worked
// out on the graphics card from one clock, so a frame in which nothing lands uploads nothing.
import { makeRng } from '../../bases/core/index.ts'
import { FLASH, PIECES, PUFF, piecesOf, type Weight } from './rules.ts'

/** Puffs lie in the first places, so they are drawn under what flies out of them. */
export const PUFFS = 28
export const PLACES = PUFFS + 120
/** x y z, born; speed x y z, life; kind, look, size, chance */
export const STRIDE = 12
const MANY = 1021

export class ContactPool {
  readonly data = new Float32Array(PLACES * STRIDE)
  /** the clock (s); starts over whenever nothing is left, so it never grows coarse */
  now = 0
  /** places written since the last upload: from, to (none: from > to) */
  from = PLACES
  to = -1
  blows = 0
  private ends = 0
  private puff = 0
  private bit = 0
  // (Chances from a table, and the blow itself in one array: a fraction handed to another function may be put on the heap, and
  // with fifteen pieces a blow that was 10 kB each.)
  private readonly chances = new Float32Array(MANY)
  private next = 0
  /** the blow being written: x y z, its way (dx, dz) */
  private readonly blow = new Float32Array(5)

  constructor() {
    const rnd = makeRng(40961)
    for (let i = 0; i < this.chances.length; i++) this.chances[i] = rnd()
  }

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
    this.now = this.ends = this.puff = this.bit = 0
    this.from = 0
    this.to = PLACES - 1
  }

  sent(): void {
    this.from = PLACES
    this.to = -1
  }

  /**
   * A blow at (x, y, z) that went along (dx, dz), a unit vector; (0, 0) when nobody knows, and then it goes to all sides.
   * `flat`: a hard landing, whose pieces stay low.
   */
  burst(weight: Weight, look: number, x: number, y: number, z: number, dx: number, dz: number, flat: boolean, share: number, calm: boolean): void {
    this.blows++
    const { blow } = this
    blow[0] = x
    blow[1] = y
    blow[2] = z
    blow[3] = dx
    blow[4] = dz
    for (let kind = 0; kind < PIECES.length; kind++) {
      if (kind !== FLASH || !flat) this.throwAll(kind, piecesOf(weight, kind, share, calm), look, flat)
    }
  }

  private throwAll(kind: number, n: number, look: number, flat: boolean): void {
    const { data, blow, chances } = this
    const p = PIECES[kind]
    const known = blow[3] !== 0 || blow[4] !== 0
    let c = this.next
    // (what is not known is chosen anew each blow, so no two are the same star)
    const own = known ? Math.atan2(blow[3], blow[4]) : chances[c++ % MANY] * Math.PI * 2
    const spread = known && !flat ? p.spread : Math.PI
    for (let i = 0; i < n; i++) {
      let at: number
      if (kind === PUFF) {
        at = this.puff
        this.puff = (this.puff + 1) % PUFFS
      } else {
        at = PUFFS + this.bit
        this.bit = (this.bit + 1) % (PLACES - PUFFS)
      }
      const o = at * STRIDE
      // (uneven on purpose: an evenly filled ring reads as a badge, not as something that broke loose)
      // (and more to the sides than straight on: the camera looks along most blows, and there the body is in the way)
      const a = own + (i % 2 ? 1 : -1) * (0.25 + 0.75 * chances[c++ % MANY]) * spread
      const v = p.speed[0] + (p.speed[1] - p.speed[0]) * chances[c++ % MANY]
      const up = flat ? 0.08 + 0.2 * chances[c++ % MANY] : -0.35 + 1.4 * chances[c++ % MANY]
      const along = Math.cos(up) * v
      data[o] = blow[0] + (chances[c++ % MANY] - 0.5) * 0.1
      data[o + 1] = blow[1] + (chances[c++ % MANY] - 0.5) * (flat ? 0.04 : 0.14)
      data[o + 2] = blow[2] + (chances[c++ % MANY] - 0.5) * 0.1
      data[o + 3] = this.now
      data[o + 4] = Math.sin(a) * along
      data[o + 5] = Math.sin(up) * v
      data[o + 6] = Math.cos(a) * along
      const life = p.life[0] + (p.life[1] - p.life[0]) * chances[c++ % MANY]
      data[o + 7] = life
      data[o + 8] = kind
      data[o + 9] = look
      data[o + 10] = p.size[0] + (p.size[1] - p.size[0]) * chances[c++ % MANY]
      data[o + 11] = chances[c++ % MANY]
      if (this.now + life > this.ends) this.ends = this.now + life
      if (at < this.from) this.from = at
      if (at > this.to) this.to = at
    }
    this.next = c % MANY
  }
}
