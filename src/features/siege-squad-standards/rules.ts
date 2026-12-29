// How a squad's standard flies (pure): the cloth goes where the air goes that its bearer feels, the world's wind less their
// own way. So a squad that stands has it blowing as the grass does, one that runs has it streaming behind. Metres, seconds.
import { WIND, gustAt } from '../../game/wind.ts'

export const FLY = {
  /** m/s: the wind between gusts, and what a gust adds */
  wind: 2.3,
  gust: 2.6,
  /** m/s of air in which a cloth stands straight out */
  full: 6.4,
  /** it never hangs quite dead, or nobody could read its sign */
  least: 0.42,
  /** 1/s: how soon the heavy cloth follows the air */
  ease: 3.2,
  /** m/s: faster than anybody runs; what looks quicker is a step the rules took all at once */
  fastest: 7,
  /** m: a standard this far from where it was is another one's */
  same: 1.5,
} as const

/** Numbers a flag: where it was (x, z), the air it has felt (x, z), and its own moment in the ripples. */
const N = 5

/** All standards of one battle, from picture to picture. They have no names, so each is known by where it was. */
export class Flight {
  private was: Float32Array
  private now: Float32Array
  private count = 0
  private t = NaN

  constructor(most: number) {
    this.was = new Float32Array(most * N)
    this.now = new Float32Array(most * N)
  }

  /**
   * `at`: the bearers' matrices, 16 numbers each. Into `out`, 4 each: which way the cloth flies seen from its bearer (sine and
   * cosine, 0 the way they look), how straight it stands out (0-1), and its moment. `time`: the wind's; it stands still while
   * the game is paused and with Reduce Motion. Allocates nothing.
   */
  fly(at: ArrayLike<number>, count: number, time: number, out: Float32Array): void {
    const dt = time > this.t ? Math.min(0.1, time - this.t) : 0
    this.t = time
    const a = this.was
    const b = this.now
    const k = 1 - Math.exp(-FLY.ease * dt)
    for (let i = 0; i < count; i++) {
      const m = i * 16
      const n = i * N
      const x = at[m + 12]
      const z = at[m + 14]
      const blow = FLY.wind + FLY.gust * gustAt(x, z, time)
      let ax = WIND.dirX * blow
      let az = WIND.dirZ * blow
      const j = this.find(x, z, i)
      if (j < 0) b[n + 4] = (Math.abs(x * 12.9898 + z * 78.233) % 1) * 6.2832
      else {
        const o = j * N
        if (dt > 0) {
          let vx = (x - a[o]) / dt
          let vz = (z - a[o + 1]) / dt
          const v = Math.sqrt(vx * vx + vz * vz)
          if (v > FLY.fastest) {
            vx *= FLY.fastest / v
            vz *= FLY.fastest / v
          }
          ax = a[o + 2] + (ax - vx - a[o + 2]) * k
          az = a[o + 3] + (az - vz - a[o + 3]) * k
        } else {
          ax = a[o + 2]
          az = a[o + 3]
        }
        b[n + 4] = a[o + 4]
      }
      b[n] = x
      b[n + 1] = z
      b[n + 2] = ax
      b[n + 3] = az
      const air = Math.sqrt(ax * ax + az * az)
      // the bearer looks along the matrix's third column, which may be drawn smaller
      const s = at[m + 8]
      const c = at[m + 10]
      const l = air * Math.sqrt(s * s + c * c)
      const q = i * 4
      out[q] = l > 1e-6 ? (ax * c - az * s) / l : 0
      out[q + 1] = l > 1e-6 ? (ax * s + az * c) / l : -1
      out[q + 2] = Math.min(1, FLY.least + ((1 - FLY.least) * air) / FLY.full)
      out[q + 3] = b[n + 4]
    }
    this.was = b
    this.now = a
    this.count = count
  }

  /** Which of the last picture's flags this is: mostly the one in the same place of the list. -1: a new one. */
  private find(x: number, z: number, i: number): number {
    if (i < this.count && this.near(x, z, i) < FLY.same * FLY.same) return i
    let best = -1
    let least = FLY.same * FLY.same
    for (let j = 0; j < this.count; j++) {
      const d = this.near(x, z, j)
      if (d < least) {
        least = d
        best = j
      }
    }
    return best
  }

  private near(x: number, z: number, j: number): number {
    const dx = this.was[j * N] - x
    const dz = this.was[j * N + 1] - z
    return dx * dx + dz * dz
  }
}
