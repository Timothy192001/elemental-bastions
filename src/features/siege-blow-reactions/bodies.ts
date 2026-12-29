// Who has been struck and what their body does about it, from picture to picture. No page, no Three. Everybody is in typed
// arrays: nothing is made while a fight goes on.
import type { Figure } from '../../bases/integration/stage3/index.ts'
import { REACT } from '../../game/react.ts'
import { REACTS, awayFrom, hopAt, hopHigh, kickFor, layAt, leanFor, smooth, turnFor, wrap } from './rules.ts'

const MOST = 160
const GOLDEN = 0.6180339
const { fall, lie, rise } = REACT.down
const LONGEST = 1 / 60
/** The lean below which a body is at rest (rad, and rad/s). */
const REST = 0.004

/** The fall every body plays, as far as it matters here. */
export interface Fall {
  /** where it ends, from the body's own front (rad) */
  lies: number
  /** how far from upright it is (rad), `fps` a second, and how long it goes on (s) */
  tilt: ArrayLike<number>
  fps: number
  long: number
}

export class Bodies {
  /** What to add to a soldier as they are drawn, after `step`: metres, radians, and how far up leans over the ground. */
  x = 0
  z = 0
  lift = 0
  yaw = 0
  leanX = 0
  leanZ = 0
  /** How far a body in the air is laid back (rad), and toward where (a yaw). */
  lay = 0
  toward = 0
  /** Reduce Motion: nobody flies, and a body gives half as much. */
  calm = false

  private readonly slots = new Map<number, number>()
  private readonly free: number[] = []
  private frame = 0
  private readonly seen = new Int32Array(MOST)
  /** blows seen of a soldier so far; 1 while they are falling or lie */
  private readonly hits = new Int32Array(MOST)
  private readonly down = new Uint8Array(MOST)
  /** seconds since the fall began, and since the last blow told by `blow` */
  private readonly t = new Float32Array(MOST)
  private readonly since = new Float32Array(MOST)
  private readonly lx = new Float32Array(MOST)
  private readonly lz = new Float32Array(MOST)
  private readonly vx = new Float32Array(MOST)
  private readonly vz = new Float32Array(MOST)
  private readonly turn = new Float32Array(MOST)
  private readonly high = new Float32Array(MOST)
  /** how much of the turn shows: less and less as they get up again */
  private readonly lying = new Float32Array(MOST)
  /** the way the last told blow went (a yaw), and its shove */
  private readonly away = new Float32Array(MOST)
  private readonly shove = new Float32Array(MOST)

  constructor() {
    this.clear()
  }

  clear(): void {
    this.slots.clear()
    this.free.length = 0
    for (let i = MOST - 1; i >= 0; i--) this.free.push(i)
  }

  get size(): number {
    return this.slots.size
  }

  /** A new picture. */
  begin(): void {
    this.frame++
  }

  /** A blow on somebody of whom the siege keeps no clocks (inside the walls). `away`: the way it went, a yaw. */
  blow(key: number, away: number, knock: number, weight: number): void {
    const i = this.take(key)
    if (i < 0 || this.down[i]) return
    this.away[i] = away
    this.shove[i] = knock
    this.since[i] = 0
    this.push(i, away, weight)
  }

  /** One soldier moves on by `dt` s. False: nothing to add, draw them as they are. */
  step(f: Figure, dt: number, fallen: Fall): boolean {
    let i = this.slots.get(f.key) ?? -1
    const s = f.soldier
    const falls = !f.alive || (!!s && s.downT >= 0)
    if (i < 0) {
      // (only a fresh blow is worth a place: a body that has long lain there stays as it is)
      const fresh = s ? (f.alive ? s.hitT < 0.1 || (s.downT >= 0 && s.downT < 0.1) : s.deadT < 0.1) : false
      if (!fresh) return false
      i = this.take(f.key)
      if (i < 0) return false
      this.hits[i] = s!.hitsN - 1
    }
    this.seen[i] = this.frame
    this.since[i] += dt

    if (falls && !this.down[i]) this.topple(i, f, fallen.lies)
    else if (!falls) this.down[i] = 0
    if (s && s.hitsN !== this.hits[i]) {
      this.hits[i] = s.hitsN
      if (!falls) {
        const v = Math.sqrt(s.kx * s.kx + s.kz * s.kz)
        this.push(i, v >= REACTS.aimed ? Math.atan2(s.kx, s.kz) : awayFrom(s.hitSideV, s.yaw), s.lastWeight)
      }
    }
    this.swing(i, dt)
    const leaning = Math.abs(this.lx[i]) + Math.abs(this.lz[i]) > REST || Math.abs(this.vx[i]) + Math.abs(this.vz[i]) > REST * 8

    this.x = this.z = this.lift = this.yaw = this.lay = 0
    if (falls) {
      this.t[i] += dt
      if (f.alive) this.lying[i] = 1 - smooth((s!.downT - fall - lie) / rise)
      this.yaw = this.turn[i] * smooth(this.t[i] / REACTS.turn.time) * this.lying[i]
      this.lift = hopAt(this.high[i], this.t[i])
      if (this.high[i] > 0 && this.lying[i] === 1) {
        // (the clocks of the crowd's fall: army.ts `crowdPose`)
        const at = f.alive ? (s!.downT / (fall + 0.25)) * fallen.long : f.deadT * 1.3
        const n = Math.min(fallen.tilt.length - 1, Math.max(0, Math.floor(at * fallen.fps)))
        this.lay = layAt(this.high[i], this.t[i], fallen.tilt[n])
        this.toward = f.yaw + this.yaw + fallen.lies
      }
    } else if (!leaning && this.since[i] > REACTS.recent && (!s || s.hitT > REACTS.recent)) {
      this.slots.delete(f.key)
      this.free.push(i)
      return false
    }
    const k = this.calm ? 0.5 : 1
    this.leanX = this.lx[i] * k
    this.leanZ = this.lz[i] * k
    if (!s && f.alive) {
      this.x = this.leanX * REACTS.give
      this.z = this.leanZ * REACTS.give
    }
    return true
  }

  /** Somebody goes down: which way, and whether the ground lets go of them. */
  private topple(i: number, f: Figure, lies: number): void {
    const s = f.soldier
    this.down[i] = this.lying[i] = 1
    this.t[i] = this.turn[i] = this.high[i] = 0
    let speed = 0
    let away = 0
    if (s) {
      speed = Math.sqrt(s.kx * s.kx + s.kz * s.kz)
      away = speed >= REACTS.aimed ? Math.atan2(s.kx, s.kz) : awayFrom(s.hitSideV, s.yaw)
    } else {
      if (this.since[i] > REACTS.recent) return
      speed = this.shove[i]
      away = this.away[i]
    }
    this.turn[i] = turnFor(f.yaw, lies, away, speed, (f.key * GOLDEN) % 1)
    // (whoever stands on the wall falls where they are)
    if (!this.calm && f.lift < 0.5) this.high[i] = hopHigh(speed)
  }

  private push(i: number, away: number, weight: number): void {
    const v = kickFor(leanFor(weight))
    this.vx[i] += Math.sin(away) * v
    this.vz[i] += Math.cos(away) * v
    // (blows add up, but nobody is bent over by a hail of them)
    const now = Math.sqrt(this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i])
    const most = kickFor(REACTS.lean.most)
    if (now > most) {
      this.vx[i] *= most / now
      this.vz[i] *= most / now
    }
  }

  private swing(i: number, dt: number): void {
    const { spring: w, damp: z } = REACTS.lean
    let left = Math.min(dt, 0.1)
    while (left > 1e-6) {
      const h = left < LONGEST ? left : LONGEST
      left -= h
      this.vx[i] += (-w * w * this.lx[i] - 2 * z * w * this.vx[i]) * h
      this.vz[i] += (-w * w * this.lz[i] - 2 * z * w * this.vz[i]) * h
      this.lx[i] += this.vx[i] * h
      this.lz[i] += this.vz[i] * h
    }
  }

  private take(key: number): number {
    const had = this.slots.get(key)
    if (had !== undefined) return had
    if (!this.free.length) this.sweep()
    const i = this.free.pop()
    if (i === undefined) return -1
    this.slots.set(key, i)
    this.seen[i] = this.frame
    this.hits[i] = this.down[i] = 0
    this.t[i] = this.lx[i] = this.lz[i] = this.vx[i] = this.vz[i] = this.turn[i] = this.high[i] = 0
    this.since[i] = 9
    return i
  }

  /** The places of those who are gone go to others. */
  private sweep(): void {
    for (const [key, i] of this.slots) {
      if (this.frame - this.seen[i] < 30) continue
      this.slots.delete(key)
      this.free.push(i)
    }
  }
}

/** Where a body lies once it has fallen, from its own front (rad): from feet to head, in the crowd's own baked pictures. */
export function liesToward(headX: number, headZ: number): number {
  return headX * headX + headZ * headZ < 0.09 ? Math.PI : wrap(Math.atan2(headX, headZ))
}
