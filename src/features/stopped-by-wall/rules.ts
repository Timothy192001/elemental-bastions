// Running into a wall at home (pure: no page, no three.js): how far off it is, how fast it may still be met, and when the hands
// are on it. Nothing in here is made anew in a frame.
import type { Shape } from '../../bases/walker/collide.ts'

export const CATCH = {
  /** faster than this toward a wall and it is caught with the hands (m/s; the walk is 1.60 and just stops) */
  from: 2.8,
  /** a wall met more along than against is slid along as before (share of the speed that goes into it) */
  square: 0.62,
  /** what is lower than this is no wall to lean on: a crate, a rail, a trough (m) */
  low: 1.7,
  /** the speed the wall is met at (m/s), and how hard is braked for it (m/s a second) */
  touch: 2.2,
  brake: 30,
  /** the hands go up this long before the wall is reached, and are up in `rise` (s) */
  early: 0.24,
  rise: 0.17,
  /** they stay this long, and sink again in `sink`; in `away` when somebody walks off (s) */
  hold: 0.34,
  sink: 0.36,
  away: 0.16,
  /** the stone a hand can find: this far before a wall's foot, to this far behind it (m) */
  reach: [-0.15, 0.42],
  /** the elbows give: most after this long (s) */
  give: 0.09,
} as const

/** A wall ahead: the straight way to it (from the walker's middle, m) and the way out of it. */
export interface Ahead { off: number; nx: number; nz: number }

/** The first wall at least `low` high on the way (dx, dz) (unit) from (x, z), no further than `most`. False: none. */
export function wallAhead(shapes: readonly Shape[], x: number, z: number, dx: number, dz: number, most: number, low: number, out: Ahead): boolean {
  let best = most
  let found = false
  for (let k = 0; k < shapes.length; k++) {
    const s = shapes[k]
    if (s.height < low || x < s.minX - most || x > s.maxX + most || z < s.minZ - most || z > s.maxZ + most) continue
    for (let i = 0, n = s.pts.length; i < n; i++) {
      const a = s.pts[i]
      const b = s.pts[i + 1 < n ? i + 1 : 0]
      const ex = b[0] - a[0]
      const ez = b[1] - a[1]
      const den = dx * ez - dz * ex
      if (den < 1e-9 && den > -1e-9) continue
      const ax = a[0] - x
      const az = a[1] - z
      const t = (ax * ez - az * ex) / den
      const u = (ax * dz - az * dx) / den
      if (!(t >= 0 && t < best && u >= 0 && u <= 1)) continue
      best = t
      found = true
      // the way out is the one against us
      const len = Math.sqrt(ex * ex + ez * ez) * (dx * ez - dz * ex > 0 ? -1 : 1)
      out.nx = ez / len
      out.nz = -ex / len
      out.off = -t * (dx * out.nx + dz * out.nz)
    }
  }
  return found
}

/** The fastest a wall `gap` metres away may be run at (m/s). */
export const mayRun = (gap: number): number => (gap > 0 ? Math.sqrt(CATCH.touch * CATCH.touch + 2 * CATCH.brake * gap) : CATCH.touch)

/** One walker and the wall they run into. */
export class Catch {
  /** how far the hands are up, 0..1 (straight in time; `eased` for the body) */
  up = 0
  /** seconds since the wall was met; below 0: not yet */
  met = -1
  /** the wall: a point of it, and the way out */
  px = 0
  pz = 0
  nx = 0
  nz = 1
  /** they are on their way into it */
  coming = false
  /** where they will stand at it */
  sx = 0
  sz = 0
  /** how far behind that wall's foot the stone is that each hand finds (left, right; m), NaN: none in reach */
  readonly back: [number, number] = [NaN, NaN]
  /** it has been looked for */
  seen = false

  /** After a frame of `dt`: `off` metres from the wall's face now, `into` m/s toward it, `radius` the walker's own size. */
  step(dt: number, off: number, into: number, radius: number): void {
    if (this.up <= 0 && !this.coming) return
    if (this.met < 0 && this.coming && off <= radius + 0.03) this.met = 0
    else if (this.met >= 0) this.met += dt
    const near = this.met < 0 ? this.coming && off - radius <= CATCH.early * (into > CATCH.touch ? into : CATCH.touch) : this.met < CATCH.hold
    const gone = off > radius + 0.12 && this.met >= 0
    if (near && !gone) this.up = Math.min(1, this.up + dt / CATCH.rise)
    else this.up = Math.max(0, this.up - dt / (gone || this.met < 0 ? CATCH.away : CATCH.sink))
    if (this.up <= 0 && (this.met >= 0 || !this.coming)) this.end()
  }

  /** the hands' share of the pose, 0..1 */
  get eased(): number { return this.up * this.up * (3 - 2 * this.up) }

  /** how far the elbows have given way, 0..1 */
  get give(): number {
    if (this.met < 0) return 0
    const t = this.met / CATCH.give
    return t * Math.exp(1 - t)
  }

  end(): void {
    this.up = 0
    this.met = -1
    this.coming = false
    this.seen = false
  }
}
