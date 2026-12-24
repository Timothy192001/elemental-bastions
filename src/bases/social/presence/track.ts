// One other walker, from about ten steps a second to a smooth walk. Pure, and nothing is made while it runs.
//
// As in the duel (net/interpolate.ts) the picture is a little in the past, between two steps that are known, by as much
// as this walker's connection needs. Unlike there, every walker has steps of their own, with the time they were taken.
import { LERP, mixAngle } from '../../../net/interpolate.ts'
import { wrapAngle } from '../../../game/smooth.ts'
import { clamp } from '../../core/index.ts'
import { PRESENCE } from './protocol.ts'

const BETWEEN = 1000 / PRESENCE.sendHz

export const TRACK = {
  /** how far in the past (ms): one step and a little, and what the connection adds, at most */
  least: BETWEEN + 20,
  most: 600,
  /** the delay changes by this share of the time that passes: nobody is seen to hurry or drag */
  drift: 0.12,
  /** with no news a walker goes on this long, then stands (ms) */
  guess: 150,
  /** the body follows the steps by about this much (s): no corner where two steps meet or a guess was wrong */
  follow: 0.08,
  /** a longer gap in the middle of a walk is not walked slowly through (ms) */
  gap: 1000,
  /** the legs' pace follows the ground that is covered at this rate (1/s) */
  pace: 20,
} as const

const KEEP = 16

/** What is shown of a walker, now. */
export interface Shown {
  x: number
  z: number
  yaw: number
  /** m/s over the ground, as the legs should show it */
  speed: number
  /** rad/s, + = to their right (as in walker.ts) */
  turnRate: number
}

export class Track {
  /** the last steps, oldest first from `head` */
  private readonly t = new Float64Array(KEEP)
  private readonly x = new Float64Array(KEEP)
  private readonly z = new Float64Array(KEEP)
  private readonly yaw = new Float64Array(KEEP)
  private readonly going = new Uint8Array(KEEP)
  private head = 0
  private count = 0
  /** how late their steps come (ms), and how far in the past they are shown */
  private late = 0
  private delay: number = TRACK.least
  private at = -Infinity

  /** Put down here, standing: just arrived, or back after a dropped connection. */
  reset(at: number, x: number, z: number, yaw: number, out: Shown): void {
    this.head = this.count = 0
    this.at = -Infinity
    this.add(at, x, z, yaw, false)
    out.x = x
    out.z = z
    out.yaw = yaw
    out.speed = out.turnRate = 0
  }

  /** A step taken at `at`, heard of at `now` (both the room's clock, ms). */
  push(at: number, x: number, z: number, yaw: number, going: boolean, now: number): void {
    if (this.count && at <= this.t[this.i(this.count - 1)]) return
    this.add(at, x, z, yaw, going)
    const slow = clamp(now - at, 0, TRACK.most)
    this.late += (slow - this.late) * (slow > this.late ? 0.5 : 0.03)
  }

  private add(at: number, x: number, z: number, yaw: number, going: boolean): void {
    if (this.count === KEEP) {
      this.head = (this.head + 1) % KEEP
      this.count--
    }
    const i = this.i(this.count++)
    this.t[i] = at
    this.x[i] = x
    this.z[i] = z
    this.yaw[i] = yaw
    this.going[i] = going ? 1 : 0
  }

  private i(n: number): number {
    return (this.head + n) % KEEP
  }

  /** The picture at `now` (the room's clock, ms), `dt` seconds after the last one. */
  show(now: number, dt: number, out: Shown): void {
    if (!this.count || !(dt > 0)) return
    const want = Math.min(TRACK.most, TRACK.least + this.late)
    const end = this.i(this.count - 1)
    // (standing: nobody sees the time move)
    if (!this.going[end] && this.at >= this.t[end]) this.delay = want
    else this.delay += clamp(want - this.delay, -TRACK.drift * dt * 1000, TRACK.drift * dt * 1000)
    this.at = Math.max(this.at, now - this.delay)
    const at = this.at

    let n = this.count - 1
    while (n > 0 && this.t[this.i(n)] > at) n--
    const a = this.i(n)
    let x = this.x[a]
    let z = this.z[a]
    let yaw = this.yaw[a]
    if (n < this.count - 1) {
      const b = this.i(n + 1)
      const end = this.t[b]
      // somebody who stood set off just before the first step that is heard of
      const from = Math.max(this.t[a], end - (this.going[a] ? TRACK.gap : BETWEEN))
      const way = Math.hypot(this.x[b] - x, this.z[b] - z)
      if (at > from && way <= LERP.jump + (end - from) * 0.007) {
        const u = clamp((at - from) / (end - from), 0, 1)
        x += (this.x[b] - x) * u
        z += (this.z[b] - z) * u
        yaw = mixAngle(yaw, this.yaw[b], u)
      }
    } else if (this.going[a] && n > 0) {
      const p = this.i(n - 1)
      const span = Math.max(BETWEEN / 2, Math.min(this.going[p] ? Infinity : BETWEEN, this.t[a] - this.t[p]))
      const vx = (x - this.x[p]) / span
      const vz = (z - this.z[p]) / span
      if (Math.hypot(vx, vz) < 0.008) {
        const over = Math.min(TRACK.guess, at - this.t[a])
        x += vx * over
        z += vz * over
      }
    }
    const dx = x - out.x
    const dz = z - out.z
    const left = Math.hypot(dx, dz)
    // there: standing still; too far to have been walked: put there
    const k = left < 0.001 || left > LERP.jump ? 1 : 1 - Math.exp(-dt / TRACK.follow)
    out.x += dx * k
    out.z += dz * k
    if (k === 1) {
      out.x = x
      out.z = z
    }
    const pace = left > LERP.jump ? 0 : (left * k) / dt
    const turn = wrapAngle(yaw - out.yaw) * (left > LERP.jump ? 1 : 1 - Math.exp(-dt / TRACK.follow))
    out.turnRate = Math.abs(turn) < 1e-5 ? 0 : -turn / dt
    out.yaw = wrapAngle(out.yaw + turn)
    out.speed += (pace - out.speed) * (1 - Math.exp(-TRACK.pace * dt))
    if (out.speed < 0.03) out.speed = 0
  }
}
