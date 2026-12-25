// The rules of the marks a fight leaves on the ground (pure: no page, no three.js): how long each faction's lasts, how it
// fades, how wide a blow's is, and which place of the ring buffer the next one takes. Tests: combat-ground-decals.test.ts.
import type { FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'

/** The cell of the painted atlas, and the number the shader knows the mark by. */
export const CELL: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }

export const MARK = {
  /** most marks at once, by quality (the pool is made for the largest) */
  most: { low: 24, medium: 40, high: 64 } as Readonly<Record<Tier, number>>,
  /** seconds a mark lies there: from the smallest to the largest */
  life: [10, 14],
  /** half its width (m) */
  radius: [0.6, 2.8],
  /** it lies at full strength for this share of its life, then fades out over all the rest */
  hold: 0.3,
  /** places kept free ahead of the ring's next one: a mark there is let go early, over so many seconds, and never pops */
  ahead: 3,
  hurry: 0.5,
  /** a blow this near a young mark of the same faction (share of that mark's radius; s; m up or down) adds none to it */
  near: 0.5,
  young: 1.6,
  level: 1,
  /** ... unless it is so much wider */
  wider: 1.35,
} as const

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const smooth = (a: number, b: number, v: number): number => {
  const k = unit((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export const radiusOf = (r: number): number => Math.min(MARK.radius[1], Math.max(MARK.radius[0], r))

/** Seconds a mark `r` m in radius lies there: a big one longer. */
export const lifeOf = (r: number): number => mix(MARK.life[0], MARK.life[1], unit((r - MARK.radius[0]) / (MARK.radius[1] - MARK.radius[0])))

/** How strongly it is seen, 0-1, at `age` of `life` seconds. The shader has the same line. */
export const fadeAt = (age: number, life: number): number => (age < 0 || age >= life ? 0 : 1 - smooth(MARK.hold, 1, age / life))

/** The radius for a blow in a match, by the share of all health it took. */
export const blowRadius = (share: number): number => mix(0.75, 2, unit(share / 0.2))
/** ... for an element's burst (`size` 1: a technique's hit; the light ones of fists are smaller). */
export const burstRadius = (size: number, fist: boolean): number => mix(0.7, fist ? 1.5 : 2.6, unit((size - 0.3) / 1.9))
/** ... and for a shell or a throw of the raid, by how wide it strikes (m). */
export const shellRadius = (reach: number): number => radiusOf(reach * 0.8)

export const RAID = {
  /** a raider who loses this much at once was struck hard enough to mark the ground */
  heavy: 60,
  blow: 1.1,
  /** a fire pot at the foot of the wall it broke on, and how far out from it (m) */
  pot: 1.3,
  out: 2.1,
  /** nothing is laid below something that burst higher than this over the floor (m): it struck masonry */
  high: 1.4,
} as const

/** The least of the health a blow has to take in a match (share): burns and wind are less. */
export const LEAST = 0.012

/** Where every mark is and how old: a ring, the oldest place first. Nothing is made after the start. */
export class MarkRing {
  readonly size: number
  /** places in use: the quality's share */
  cap: number
  readonly cell: Uint8Array
  readonly x: Float32Array
  readonly y: Float32Array
  readonly z: Float32Array
  readonly r: Float32Array
  readonly born: Float32Array
  readonly life: Float32Array
  /** when it was told to go early; Infinity: it was not */
  readonly out: Float32Array
  /** the place that was told to go by the last `take`, or -1 */
  hurried = -1
  private next = 0

  constructor(size: number, cap = size) {
    this.size = size
    this.cap = Math.min(size, cap)
    this.cell = new Uint8Array(size)
    this.x = new Float32Array(size)
    this.y = new Float32Array(size)
    this.z = new Float32Array(size)
    this.r = new Float32Array(size)
    this.born = new Float32Array(size)
    this.life = new Float32Array(size)
    this.out = new Float32Array(size).fill(Infinity)
  }

  alive(i: number, now: number): boolean {
    return this.life[i] > 0 && now < this.born[i] + this.life[i] && now < this.out[i] + MARK.hurry
  }

  /** Is there a young mark of this faction already, about as wide? */
  covered(cell: number, x: number, y: number, z: number, r: number, now: number): boolean {
    for (let i = 0; i < this.size; i++) {
      if (this.cell[i] !== cell || !this.alive(i, now) || now - this.born[i] > MARK.young || this.out[i] <= now) continue
      if (r > this.r[i] * MARK.wider || Math.abs(y - this.y[i]) > MARK.level) continue
      if (Math.hypot(x - this.x[i], z - this.z[i]) < this.r[i] * MARK.near) return true
    }
    return false
  }

  /** The place the new mark has taken. */
  take(cell: number, x: number, y: number, z: number, r: number, now: number): number {
    const i = this.next % this.cap
    this.next = (i + 1) % this.cap
    this.cell[i] = cell
    this.x[i] = x
    this.y[i] = y
    this.z[i] = z
    this.r[i] = r
    this.born[i] = now
    this.life[i] = lifeOf(r)
    this.out[i] = Infinity
    const soon = (i + MARK.ahead) % this.cap
    this.hurried = -1
    if (soon !== i && this.alive(soon, now) && this.out[soon] === Infinity) {
      this.out[soon] = now
      this.hurried = soon
    }
    return i
  }

  count(now: number): number {
    let n = 0
    for (let i = 0; i < this.size; i++) if (this.alive(i, now)) n++
    return n
  }

  clear(): void {
    this.life.fill(0)
    this.out.fill(Infinity)
    this.next = 0
    this.hurried = -1
  }
}
