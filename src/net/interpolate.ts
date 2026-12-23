// Online 1v1: from 20 snapshots a second to a smooth picture. Pure.
//
// The page shows the fight a little in the past, always between two snapshots it already has. How far in the past
// follows the connection: a steady one gets the least, one whose snapshots come in bunches gets more. When the next
// one is late, bodies go on the way they were going for a moment and then stop, rather than run off the field.

import type { FighterSnap, NetEvent, SnapMsg, ThingSnap } from './protocol.ts'

export const LERP = {
  /** how far in the past (ms): this much, and more when snapshots are late */
  least: 75,
  most: 250,
  /** guessing goes on this long after the last snapshot (ms) */
  guess: 100,
  keep: 40,
  /** a body that is suddenly this far away was put there (a new round), it did not walk (m) */
  jump: 4,
} as const

const PI2 = Math.PI * 2
const mix = (a: number, b: number, u: number): number => a + (b - a) * u

export function mixAngle(a: number, b: number, u: number): number {
  let d = (b - a) % PI2
  if (d > Math.PI) d -= PI2
  if (d < -Math.PI) d += PI2
  return a + d * u
}

export interface DuelView {
  /** the snapshot everything that does not move smoothly is read from */
  snap: SnapMsg
  f: [FighterSnap, FighterSnap]
  th: ThingSnap[]
  /** what happened since the last picture */
  ev: NetEvent[]
  /** the next snapshot is overdue: this is a guess */
  late: boolean
}

export class SnapBuffer {
  private snaps: SnapMsg[] = []
  /** page clock minus room clock, by the quickest snapshots */
  private offset = NaN
  private late = 0
  private shown = -Infinity

  get latest(): SnapMsg | null {
    return this.snaps[this.snaps.length - 1] ?? null
  }

  /** how far in the past the picture is now (ms) */
  get delay(): number {
    return Math.min(LERP.most, LERP.least + this.late)
  }

  push(s: SnapMsg, now: number): void {
    if (this.latest && s.ms < this.latest.ms) return
    this.snaps.push(s)
    if (this.snaps.length > LERP.keep) this.snaps.shift()
    const d = now - s.ms
    if (!(d >= this.offset)) this.offset = d // (NaN too: the first one)
    else this.offset += (d - this.offset) * 0.01
    const slow = d - this.offset
    this.late = slow > this.late ? mix(this.late, slow, 0.5) : mix(this.late, slow, 0.02)
  }

  clear(): void {
    this.snaps.length = 0
    this.offset = NaN
    this.late = 0
    this.shown = -Infinity
  }

  /** The picture for this moment, or null before the first snapshot. */
  view(now: number): DuelView | null {
    const last = this.latest
    if (!last) return null
    const at = now - this.offset - this.delay
    let i = this.snaps.length - 1
    while (i > 0 && this.snaps[i].ms > at) i--
    const a = this.snaps[i]
    const b = this.snaps[i + 1]
    const ev: NetEvent[] = []
    // (never before their time, never twice)
    for (const s of this.snaps) if (s.ms > this.shown && s.ms <= Math.max(at, a.ms)) ev.push(...s.ev)
    this.shown = Math.max(this.shown, at, a.ms)
    if (!b) {
      const t = Math.min(LERP.guess, Math.max(0, at - a.ms)) / 1000
      const go = a.hold || a.ph !== 'fight' ? 0 : t
      return { snap: a, f: [ahead(a.f[0], go), ahead(a.f[1], go)], th: a.th, ev, late: at - a.ms > LERP.guess }
    }
    const u = Math.min(1, Math.max(0, (at - a.ms) / Math.max(1, b.ms - a.ms)))
    return { snap: a, f: [fighter(a.f[0], b.f[0], u), fighter(a.f[1], b.f[1], u)], th: things(a.th, b.th, u), ev, late: false }
  }
}

const ahead = (f: FighterSnap, t: number): FighterSnap => (t > 0 ? { ...f, x: f.x + f.vx * t, z: f.z + f.vz * t } : f)

function fighter(a: FighterSnap, b: FighterSnap, u: number): FighterSnap {
  if (Math.hypot(b.x - a.x, b.z - a.z) > LERP.jump) return a
  return {
    ...a, x: mix(a.x, b.x, u), z: mix(a.z, b.z, u), y: mix(a.y, b.y, u), yaw: mixAngle(a.yaw, b.yaw, u), sta: mix(a.sta, b.sta, u),
    // (the frame runs on inside one move only)
    fr: a.n === b.n && b.fr >= a.fr ? mix(a.fr, b.fr, u) : a.fr,
  }
}

function things(a: ThingSnap[], b: ThingSnap[], u: number): ThingSnap[] {
  return a.map((t) => {
    const o = b.find((n) => n.id === t.id)
    if (!o || Math.hypot(o.x - t.x, o.z - t.z) > LERP.jump) return t
    return { ...t, x: mix(t.x, o.x, u), z: mix(t.z, o.z, u), y: mix(t.y, o.y, u), yaw: mixAngle(t.yaw, o.yaw, u), len: mix(t.len, o.len, u), high: mix(t.high, o.high, u), half: mix(t.half, o.half, u), r: mix(t.r, o.r, u) }
  })
}
