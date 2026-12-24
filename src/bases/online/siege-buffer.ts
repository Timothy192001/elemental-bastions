// Online sieges: from a few snapshots a second to a smooth picture. Pure.
//
// The same idea as the duel's `SnapBuffer` (show the fight a little in the past, between two snapshots), for many
// squads and shots: nothing is made anew per frame, squads take curves instead of corners, shots fly their real arc,
// the picture's own clock never jumps, and after a late snapshot a squad glides back to where it should be.

import { LERP, mixAngle } from '../../net/interpolate.ts'
import { clamp } from '../core/index.ts'
import type { ShotSnap, SiegeSnap, SquadSnap, Timed } from './wire.ts'

export const SYNC = {
  /** the picture is this many snapshots behind (and never less than the duel's `LERP.least`) ... */
  behind: 1.5,
  /** ... and with a poor connection up to this (ms) */
  most: 350,
  /** the picture's clock runs at most this much faster or slower to get where it should be */
  hurry: 0.15,
  /** further off than this it is set right at once (ms) */
  skip: 600,
  /** with no news a squad slows down to a stop over this long (ms) */
  coast: 500,
  /** how fast a wrong guess is put right (share a second, exponential) */
  mend: 8,
  /** a squad this far from where it was shown was put there: no gliding (m) */
  far: 8,
  /** faster than any squad walks (m/s) */
  speed: 12,
} as const

export interface SquadView {
  id: string | number
  x: number
  y: number
  z: number
  /** how fast it moves in the picture, for the legs */
  vx: number
  vz: number
  yaw: number
  /** everything that does not move smoothly */
  snap: SquadSnap
}

export interface ShotView {
  id: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  snap: ShotSnap
}

/** Used again for every picture, and so are its lists: read it, do not keep it. A squad keeps its object while it lives. */
export interface SiegeView<S, E> {
  squads: readonly SquadView[]
  shots: readonly ShotView[]
  state: S
  /** what happened since the last picture */
  ev: readonly Timed<E>[]
  /** the next snapshot is overdue: this is a guess */
  late: boolean
}

interface SquadBody extends SquadView {
  /** how far the picture still is from the truth */
  ex: number
  ey: number
  ez: number
  eyaw: number
  /** the last picture was a guess */
  guess: boolean
  seen: number
}

interface Rec<S, E> {
  s: SiegeSnap<S, E>
  squads: Map<string | number, SquadSnap>
  shots: Map<number, ShotSnap>
  /** the next of its events to tell */
  told: number
}

const byId = <K, T extends { id: K }>(list: readonly T[]): Map<K, T> => new Map(list.map((v) => [v.id, v]))
const mix = (a: number, b: number, u: number): number => a + (b - a) * u

/** A curve from `a` to `b` with these speeds at its ends (already times the time between them). */
function curve(a: number, b: number, va: number, vb: number, u: number): number {
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * va + (3 * u2 - 2 * u3) * b + (u3 - u2) * vb
}

/** An end speed that cannot carry a walker past where it is going, or backward. */
const tame = (v: number, d: number): number => (d > 0 ? clamp(v, 0, 3 * d) : clamp(v, 3 * d, 0))

export class SiegeBuffer<S = unknown, E = unknown> {
  private recs: Rec<S, E>[] = []
  /** page clock minus server clock, by the quickest snapshots */
  private offset = NaN
  private lateBy = 0
  private gap = 0
  /** the moment shown (server clock), and when it was shown (page clock) */
  private at = NaN
  private last = 0
  private frame = 0
  private readonly bodies = new Map<string | number, SquadBody>()
  private readonly shots: ShotView[] = []
  private readonly spare: ShotView[] = []
  private readonly out = { squads: [] as SquadBody[], shots: this.shots, state: undefined as S, ev: [] as Timed<E>[], late: false }
  private drawn = false

  get latest(): SiegeSnap<S, E> | null {
    return this.recs[this.recs.length - 1]?.s ?? null
  }

  /** how far in the past the picture wants to be (ms) */
  get delay(): number {
    return Math.min(SYNC.most, Math.max(LERP.least, this.gap * SYNC.behind) + this.lateBy)
  }

  push(s: SiegeSnap<S, E>, now: number): void {
    const prev = this.latest
    if (prev && s.ms <= prev.ms) return
    if (prev) this.gap = this.gap ? mix(this.gap, s.ms - prev.ms, 0.1) : s.ms - prev.ms
    this.recs.push({ s, squads: byId(s.squads), shots: byId(s.shots), told: 0 })
    if (this.recs.length > LERP.keep) this.recs.shift()
    const d = now - s.ms
    if (!(d >= this.offset)) this.offset = d // (NaN too: the first one)
    else this.offset += (d - this.offset) * 0.01
    const slow = d - this.offset
    this.lateBy = mix(this.lateBy, slow, slow > this.lateBy ? 0.5 : 0.02)
  }

  /** A new connection to the same siege: the picture stays up, and glides over to the new snapshots. */
  rejoin(): void {
    this.recs.length = 0
    this.offset = this.at = NaN
    this.lateBy = 0
    for (const b of this.out.squads) b.guess = true
    while (this.shots.length) this.spare.push(this.shots.pop()!)
  }

  /** Another siege: everything goes. */
  clear(): void {
    this.rejoin()
    this.gap = 0
    this.bodies.clear()
    this.out.squads.length = this.out.ev.length = 0
    this.drawn = false
  }

  /** The picture for this moment, or null before the first snapshot. */
  view(now: number): SiegeView<S, E> | null {
    const { recs, out } = this
    const dt = Math.max(0, now - this.last)
    this.last = now
    out.ev.length = 0
    if (!recs.length) return this.drawn ? out : null
    this.drawn = true
    this.frame++

    const want = now - this.offset - this.delay
    const off = want - (this.at + dt)
    if (!(Math.abs(off) <= SYNC.skip)) this.at = want
    else this.at += dt * (1 + clamp(off / 400, -SYNC.hurry, SYNC.hurry))
    const at = this.at

    let i = recs.length - 1
    while (i > 0 && recs[i].s.ms > at) i--
    const a = recs[i]
    const b = recs[i + 1] as Rec<S, E> | undefined
    for (let k = 0; k <= i + 1 && k < recs.length; k++) {
      const r = recs[k]
      while (r.told < r.s.ev.length && (r.s.ev[r.told].ms ?? r.s.ms) <= at) out.ev.push(r.s.ev[r.told++])
    }
    // (all told: the ones before `a` are not needed again)
    for (; i > 0; i--) recs.shift()

    out.state = a.s.state
    out.late = !b && at - a.s.ms > LERP.guess
    this.squadsAt(a, b, at, dt)
    this.shotsAt(a, b, at)
    return out
  }

  private squadsAt(a: Rec<S, E>, b: Rec<S, E> | undefined, at: number, dt: number): void {
    const list = this.out.squads
    const span = b ? b.s.ms - a.s.ms : 0
    const u = b ? clamp((at - a.s.ms) / span, 0, 1) : 0
    const h = span / 1000
    const t = Math.max(0, at - a.s.ms)
    const mend = Math.exp((-SYNC.mend * dt) / 1000)
    for (const p of a.s.squads) {
      const q = b?.squads.get(p.id)
      let { x, y, z, yaw, vx, vz } = p
      let guess = false
      if (q) {
        const dx = q.x - p.x
        const dz = q.z - p.z
        if (Math.hypot(dx, dz) <= LERP.jump + SYNC.speed * h) {
          x = curve(p.x, q.x, tame(p.vx * h, dx), tame(q.vx * h, dx), u)
          z = curve(p.z, q.z, tame(p.vz * h, dz), tame(q.vz * h, dz), u)
          y = mix(p.y, q.y, u)
          yaw = mixAngle(p.yaw, q.yaw, u)
          vx = mix(p.vx, q.vx, u)
          vz = mix(p.vz, q.vz, u)
        }
      } else if (!b) {
        // on the way it was going, slower and slower
        const c = Math.min(t, SYNC.coast)
        const go = (c - (c * c) / (2 * SYNC.coast)) / 1000
        const k = 1 - c / SYNC.coast
        x += vx * go
        z += vz * go
        vx *= k
        vz *= k
        guess = true
      }
      let o = this.bodies.get(p.id)
      if (!o) {
        o = { id: p.id, x, y, z, vx, vz, yaw, snap: p, ex: 0, ey: 0, ez: 0, eyaw: 0, guess, seen: 0 }
        this.bodies.set(p.id, o)
        list.push(o)
      } else if (o.guess && (!guess || o.snap !== p)) {
        // news after a guess: start from where it is in the picture, one step on
        const s = dt / 1000
        o.ex = o.x + o.vx * s - x
        o.ey = o.y - y
        o.ez = o.z + o.vz * s - z
        o.eyaw = mixAngle(0, o.yaw - yaw, 1)
        if (Math.hypot(o.ex, o.ez) > SYNC.far) o.ex = o.ey = o.ez = o.eyaw = 0
      } else {
        o.ex *= mend
        o.ey *= mend
        o.ez *= mend
        o.eyaw *= mend
      }
      o.x = x + o.ex
      o.y = y + o.ey
      o.z = z + o.ez
      o.yaw = yaw + o.eyaw
      o.vx = vx
      o.vz = vz
      o.snap = p
      o.guess = guess
      o.seen = this.frame
    }
    let n = 0
    for (const o of list) {
      if (o.seen === this.frame) list[n++] = o
      else this.bodies.delete(o.id)
    }
    list.length = n
  }

  private shotsAt(a: Rec<S, E>, b: Rec<S, E> | undefined, at: number): void {
    let n = 0
    for (const p of a.s.shots) {
      const t = (at - a.s.ms) / 1000
      if (t <= p.left && at >= p.born) this.fly(n++, p, t, b?.shots.get(p.id), b ? (b.s.ms - a.s.ms) / 1000 : 0)
    }
    // fired since: they leave the turret when they really did, not a snapshot later in mid-air
    if (b) for (const q of b.s.shots) if (at >= q.born && !a.shots.has(q.id)) this.fly(n++, q, (at - b.s.ms) / 1000, undefined, 0)
    while (this.shots.length > n) this.spare.push(this.shots.pop()!)
  }

  /** Shot `n` of the picture: `t` seconds after `p`, on the way to `q` when that is known. */
  private fly(n: number, p: ShotSnap, t: number, q: ShotSnap | undefined, h: number): void {
    const o = (this.shots[n] ??= this.spare.pop() ?? { id: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, snap: p })
    o.id = p.id
    o.snap = p
    if (q) {
      const u = clamp(t / h, 0, 1)
      o.x = curve(p.x, q.x, p.vx * h, q.vx * h, u)
      o.y = curve(p.y, q.y, p.vy * h, q.vy * h, u)
      o.z = curve(p.z, q.z, p.vz * h, q.vz * h, u)
      o.vx = mix(p.vx, q.vx, u)
      o.vy = mix(p.vy, q.vy, u)
      o.vz = mix(p.vz, q.vz, u)
    } else {
      o.x = p.x + p.vx * t
      o.y = p.y + p.vy * t - (p.g * t * t) / 2
      o.z = p.z + p.vz * t
      o.vx = p.vx
      o.vy = p.vy - p.g * t
      o.vz = p.vz
    }
  }
}
