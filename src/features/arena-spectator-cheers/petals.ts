// Pure: the petals and sparks thrown from the upper ring. A piece is written once, when it is thrown; where it is after that
// comes from its age alone (`pieceAt` here, the same sum in bursts.ts's shader), so nothing is sent to the card while it falls.
import { makeRng, type Rng } from '../../bases/core/index.ts'
import type { Tier } from '../arena-crowd-atmosphere/rules.ts'
import { WIND } from '../../game/wind.ts'

/** numbers a piece takes: from x y z, born at, velocity x y z, life, half size, seed, a spark (1) or a petal (0), shade */
export const PIECE = 12

/** pieces there may be in the air at once, and in one full burst */
export const MOST = 480
export const BURST: Readonly<Record<Tier, number>> = { low: 64, medium: 120, high: 180 }

export const FLY = {
  /** 1/s the air takes off their speed; m/s a petal sinks; m/s2 a spark falls */
  drag: 1.1,
  sink: 1.5,
  fall: 4.6,
  /** m/s the wind carries them, and how far a petal swings (m) */
  wind: 0.7,
  swing: 0.35,
  /** half the angle a burst comes from (rad), and more the bigger it is */
  arc: 0.5,
  wider: 0.6,
  /** share of sparks in it, and in a finisher's */
  sparks: 0.22,
  hot: 0.45,
} as const

export class Petals {
  readonly max: number
  readonly data: Float32Array
  /** the rows thrown since the picture last took them: `from` and `count`, round the end of the array */
  from = 0
  count = 0
  private next = 0
  private last = -1
  private readonly rnd: Rng = makeRng(6173)

  constructor(max: number) {
    this.max = max
    this.data = new Float32Array(max * PIECE)
    // (born long ago: none of them shows)
    for (let i = 0; i < max; i++) this.data[i * PIECE + 3] = -1e4
  }

  live(t: number): boolean {
    return t < this.last
  }

  /** `n` pieces from the ring at `radius` and height `y`, round the angle `mid` (x = sin, z = cos), in over the seats. */
  throw(t: number, mid: number, radius: number, y: number, power: number, n: number, sparks: number): number {
    const { rnd, data: d } = this
    const many = Math.min(this.max, Math.round(n))
    if (many <= 0) return 0
    if (!this.count) this.from = this.next
    const half = FLY.arc + FLY.wider * power
    for (let i = 0; i < many; i++) {
      const o = this.next * PIECE
      const a = mid + (((i + rnd()) / many) * 2 - 1) * half
      const sin = Math.sin(a)
      const cos = Math.cos(a)
      const r = radius - rnd() * 1.2
      const spark = rnd() < sparks
      const inward = (4 + 9 * rnd()) * (0.6 + 0.4 * power)
      const side = (rnd() - 0.5) * 4
      d[o] = sin * r
      d[o + 1] = y + rnd() * 0.8
      d[o + 2] = cos * r
      d[o + 3] = t + rnd() * 0.25
      d[o + 4] = -sin * inward + cos * side
      d[o + 5] = spark ? 5 + (3 + 2.5 * power) * rnd() : 1.5 + (1.8 + 1.6 * power) * rnd()
      d[o + 6] = -cos * inward - sin * side
      d[o + 7] = spark ? 0.8 + 0.9 * rnd() : 4 + 2.5 * rnd()
      d[o + 8] = spark ? 0.16 + 0.12 * rnd() : 0.21 + 0.14 * rnd()
      d[o + 9] = rnd()
      d[o + 10] = spark ? 1 : 0
      d[o + 11] = rnd()
      this.last = Math.max(this.last, d[o + 3] + d[o + 7])
      this.next = (this.next + 1) % this.max
    }
    this.count = Math.min(this.max, this.count + many)
    return many
  }
}

/** Where piece `i` is at `t`; null when there is none. */
export function pieceAt(d: Float32Array, i: number, t: number): { x: number; y: number; z: number } | null {
  const o = i * PIECE
  const age = t - d[o + 3]
  if (age < 0 || age >= d[o + 7]) return null
  const go = (1 - Math.exp(-FLY.drag * age)) / FLY.drag
  const spark = d[o + 10] > 0.5
  const swing = spark ? 0 : FLY.swing * Math.min(1, age) * Math.sin(age * (2 + 1.5 * d[o + 9]) + d[o + 9] * 40)
  return {
    x: d[o] + d[o + 4] * go + WIND.dirX * FLY.wind * age + swing,
    y: d[o + 1] + d[o + 5] * go - (spark ? 0.5 * FLY.fall * age * age : FLY.sink * age),
    z: d[o + 2] + d[o + 6] * go + WIND.dirZ * FLY.wind * age - swing * 0.6,
  }
}
