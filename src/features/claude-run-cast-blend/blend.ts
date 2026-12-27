// The hand-over on a finished body. The motion graph lets one clip flow into the next, but the strides, arms and leans the
// features lay over it come and go with its state, from one frame to the next, and it knows nothing of them. This stands
// after all of them: it remembers how the body was shown, and when a run gives way to a cast or a cast to a run it lets
// what is left of the old pose, and the speed each limb had, run out over the new one.
import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT, restPoint, type RigRest } from '../../game/motion-rig.ts'
import { BLEND, freeOfAim, intoTime, kindOf, left, limit, swing } from './rules.ts'

/** Four limbs, by their first bone and the last: thigh to toes, upper arm to hand. Two bones of each have a limit. */
const FIRST = [BONE.thighL, BONE.thighR, BONE.armL, BONE.armR]
const LAST = [BONE.ballL, BONE.ballR, BONE.handL, BONE.handR]
const J = makeJoints()
/** how high a ball of the foot is at rest, and what a step may be out of that (m) */
const SOLE = 0.004
/** scratch: turns (4 numbers) and turns as vectors (3) */
const Q = new Float64Array(4)
const P = new Float64Array(4)
const V = new Float64Array(3)
const W = new Float64Array(3)
/** where each ankle was, and how its foot was turned, before the hips were moved */
const ANKLE = [new Float32Array(3), new Float32Array(3)]
const FOOT = [new Float32Array(4), new Float32Array(4)]

/** the bones of a body by their number (motion-body.ts writes them every tick, and nobody else asks for them) */
type Bones = readonly ({ readonly position: { readonly x: number; readonly y: number; z: number }; readonly quaternion: { readonly x: number; readonly y: number; readonly z: number; readonly w: number; set(x: number, y: number, z: number, w: number): unknown } } | null)[]

/** V = the way from the turn `b` to the turn `a` (a * inverse(b) as a vector, radians): the short way round. */
function way(a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number): void {
  const x = -a[i + 3] * b[j] + a[i] * b[j + 3] - a[i + 1] * b[j + 2] + a[i + 2] * b[j + 1]
  const y = -a[i + 3] * b[j + 1] + a[i] * b[j + 2] + a[i + 1] * b[j + 3] - a[i + 2] * b[j]
  const z = -a[i + 3] * b[j + 2] - a[i] * b[j + 1] + a[i + 1] * b[j] + a[i + 2] * b[j + 3]
  const w = a[i + 3] * b[j + 3] + a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2]
  const l = Math.sqrt(x * x + y * y + z * z)
  const f = (w < 0 ? -1 : 1) * (l > 1e-7 ? (2 * Math.atan2(l, w < 0 ? -w : w)) / l : 2)
  V[0] = x * f
  V[1] = y * f
  V[2] = z * f
}
/** Q = the turn `b`, turned on by the vector `x` * `k`. */
function turned(x: Float64Array, i: number, k: number, b: ArrayLike<number>, j: number): void {
  const ox = x[i] * k
  const oy = x[i + 1] * k
  const oz = x[i + 2] * k
  const l = Math.sqrt(ox * ox + oy * oy + oz * oz)
  const s = l > 1e-6 ? Math.sin(l * 0.5) / l : 0.5
  const w = Math.cos(l * 0.5)
  const dx = ox * s
  const dy = oy * s
  const dz = oz * s
  Q[0] = w * b[j] + dx * b[j + 3] + dy * b[j + 2] - dz * b[j + 1]
  Q[1] = w * b[j + 1] - dx * b[j + 2] + dy * b[j + 3] + dz * b[j]
  Q[2] = w * b[j + 2] + dx * b[j + 1] - dy * b[j] + dz * b[j + 3]
  Q[3] = w * b[j + 3] - dx * b[j] - dy * b[j + 1] - dz * b[j + 2]
}
/** Keep `v`'s three numbers from `i` on no longer than `most`. */
function cap(v: Float64Array, i: number, most: number): void {
  const l = Math.sqrt(v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2])
  if (l <= most) return
  const k = most / l
  v[i] *= k
  v[i + 1] *= k
  v[i + 2] *= k
}

export class HandOver {
  /** for checks: hand-overs begun, and how often a limb had to be held to what a stride does */
  readonly made = { into: 0, out: 0, held: 0 }
  /** ... and the shoulders' turn against the knees now (radians) */
  turn = 0
  /** the body as its bones stand, arms eased and all: what is laid on it goes here first, then onto the bones */
  private readonly pose = makePose()
  /** the pose as it was shown last and the time before that; as it comes now and came last, before any of this */
  private readonly s1 = new Float32Array(FINGER_START * 4)
  private readonly s2 = new Float32Array(FINGER_START * 4)
  private readonly n0 = new Float32Array(FINGER_START * 4)
  private readonly n1 = new Float32Array(FINGER_START * 4)
  /** ... and with the upper body's hand-over on it: what the limbs are held to their limits from */
  private readonly m0 = new Float32Array(FINGER_START * 4)
  private readonly m1 = new Float32Array(FINGER_START * 4)
  /** what there is to go, and the speed to take along (turns as vectors in the parent's space) */
  private readonly x = new Float64Array(FINGER_START * 6)
  private readonly v = new Float64Array(FINGER_START * 6)
  /** the upper body's clock: seconds since it began, seconds it takes (0: nothing under way) */
  private t = 0
  private time = 0
  /** a hand-over began in the last tick: how fast the new way goes is only known now */
  private fresh = false
  /** the hips' height (leg lengths): as shown last and before that, as it came last; what there is to go, and its speed */
  private readonly rise = new Float64Array(5)
  private sink: number = BLEND.hips
  /** per limb: something is left to go; per leg: how much of a hand-over it took */
  private readonly swinging = new Uint8Array(4)
  private readonly share = new Float64Array(2)
  /** ... and how high the ball of its foot is in the pose as it came (m) */
  private readonly high = new Float64Array(2)
  /** ... and in the one that was shown last */
  private readonly was = new Float64Array(2)
  private rest: RigRest | null = null
  /** a leg all but stretched, hip to ankle (m) */
  private long = 0
  private floor = 0
  private weight = 0
  /** pictures remembered (0..2), and the time between the last two */
  private seen = 0
  private dt = 0
  private kind = 0

  reset(): void {
    this.seen = this.kind = 0
    this.turn = this.weight = this.time = 0
    this.fresh = false
    this.swinging.fill(0)
    this.x.fill(0)
    this.v.fill(0)
    this.rise.fill(0)
  }

  /**
   * After everything else has laid its hand on the body in this tick. `speed`: m/s over the ground; `legs`: how much of the
   * legs a cast leaves to the run (0..1); `free`: on the ground and nobody else's (no dodge, blow, guard): only then does a
   * hand-over begin, one under way always runs out; `counter`: the shoulders may turn against the knees.
   */
  update(dt: number, body: MotionBody, speed: number, legs: number, free: boolean, counter: boolean): void {
    const graph = body.graph as FullGraph
    const { pose, s1, s2, n0, n1, m0, m1, swinging } = this
    const { rest } = body
    const { rot, hips } = pose
    // (read off the bones and put back there: writing a pose anew would ease the arms a second time, 1.5 KB of garbage)
    const { bones, scale } = body as unknown as { bones: Bones; scale: number }
    for (let b = 1, i = 4; b < FINGER_START; b++, i += 4) {
      const q = bones[b]?.quaternion
      if (!q) continue
      rot[i] = q.x
      rot[i + 1] = q.y
      rot[i + 2] = q.z
      rot[i + 3] = q.w
    }
    // (`write` in motion-body.ts the other way round: the root stands z-up)
    const pelvis = bones[BONE.pelvis]
    if (!pelvis) return
    const at = BONE.pelvis * 3
    hips[0] = (pelvis.position.x * scale - rest.offset[at]) / rest.leg
    hips[1] = (pelvis.position.z * scale - rest.offset[at + 2]) / rest.leg
    hips[2] = (rest.offset[at + 1] - pelvis.position.y * scale) / rest.leg
    if (this.rest !== rest) {
      this.rest = rest
      const { offset } = rest
      this.floor = restPoint(rest, BONE.ballL)[1] - SOLE
      this.long = 0.985 * (Math.hypot(offset[BONE.calfL * 3], offset[BONE.calfL * 3 + 1], offset[BONE.calfL * 3 + 2]) + Math.hypot(offset[BONE.footL * 3], offset[BONE.footL * 3 + 1], offset[BONE.footL * 3 + 2]))
    }
    if (dt > BLEND.gap) this.reset()
    const kind = kindOf(graph.state)
    const known = free && this.seen === 2 && kind > 0
    const change = known && this.kind + kind === 3
    this.kind = kind
    const twisted = this.against(dt, body, speed, counter && free && kind === 2 ? legs : 0)
    for (let i = 4; i < n0.length; i++) n0[i] = rot[i]
    if (change) {
      this.before(rest)
      const { clip, t } = graph.shown
      this.t = 0
      this.time = kind === 2 ? intoTime(clip ? clip.strike - t : 0) : BLEND.out
      if (kind === 2) this.made.into++
      else this.made.out++
    }
    if (change || swinging[0] || swinging[1]) this.measure(this.high, rest)
    const upper = this.time > 0
    if (upper) this.upper(rot, dt, change)
    for (let i = 4; i < m0.length; i++) m0[i] = rot[i]
    // (a cast's own clip throws a limb and stamps as fast as it was made to)
    const held = known && kind === 1
    for (let i = 0; i < 4; i++) {
      if (held || (change && i < 2) || swinging[i]) this.limb(i, rot, dt, change, held || (change && i < 2) ? speed : -1, i < 2 && graph.legs.stands(i as 0 | 1))
    }
    if (swinging[0] || swinging[1]) this.stayAbove(rest)
    const sunk = this.hips(dt, change, held, graph, rest)
    this.fresh = change
    // (no more than was changed: each goes through three.js's own setter)
    if (upper) {
      this.put(bones, BONE.spine1, BONE.thighL)
      this.put(bones, BONE.ballR + 1, FINGER_START)
    } else if (twisted) this.put(bones, BONE.spine2, BONE.head + 1)
    for (let i = 0; i < 4; i++) if (swinging[i] || (sunk && i < 2)) this.put(bones, FIRST[i], LAST[i] + 1)
    if (sunk) pelvis.position.z = (hips[1] * rest.leg + rest.offset[at + 2]) / scale
    for (let i = 4; i < s1.length; i++) {
      s2[i] = s1[i]
      s1[i] = rot[i]
      n1[i] = n0[i]
      m1[i] = m0[i]
    }
    this.dt = dt
    if (this.seen < 2) this.seen++
  }

  /** The body was posed again and no time has gone by (a picture drawn twice): it stays as it was shown. */
  hold(body: MotionBody): void {
    const { swinging, rise } = this
    if (!this.seen || !(this.time > 0 || this.turn !== 0 || rise[3] !== 0 || swinging[0] || swinging[1] || swinging[2] || swinging[3])) return
    const { rest } = body
    const { bones, scale } = body as unknown as { bones: Bones; scale: number }
    for (let i = 4; i < this.s1.length; i++) this.pose.rot[i] = this.s1[i]
    this.put(bones, BONE.spine1, FINGER_START)
    const pelvis = bones[BONE.pelvis]
    if (pelvis) pelvis.position.z = (rise[0] * rest.leg + rest.offset[BONE.pelvis * 3 + 2]) / scale
  }

  /** The pose on the bones from `a` up to `b`. */
  private put(bones: Bones, a: number, b: number): void {
    const { rot } = this.pose
    for (let i = a * 4; a < b; a++, i += 4) bones[a]?.quaternion.set(rot[i], rot[i + 1], rot[i + 2], rot[i + 3])
  }

  /** `x` and `v` of a bone as a hand-over begins: it goes on as it went, and from there to where it should be. */
  private begin(b: number, dt: number): void {
    const { s1, x, v } = this
    const k = b * 3
    way(s1, b * 4, this.s2, b * 4)
    for (let j = 0; j < 3; j++) v[k + j] = V[j] / this.dt
    cap(v, k, BLEND.carry)
    turned(v, k, dt, s1, b * 4)
    way(Q, 0, this.n0, b * 4)
    for (let j = 0; j < 3; j++) x[k + j] = V[j]
  }

  /** ... and one tick later: what it was faster than the new way goes, it takes along. */
  private settle(b: number, dt: number, share: number): void {
    const { v } = this
    way(this.n0, b * 4, this.n1, b * 4)
    for (let j = 0; j < 3; j++) v[b * 3 + j] -= (V[j] / dt) * share
    cap(v, b * 3, BLEND.carry)
  }

  private lay(rot: Float32Array, base: Float32Array, b: number, from: Float64Array, i: number): void {
    turned(from, i, 1, base, b * 4)
    for (let j = 0; j < 4; j++) rot[b * 4 + j] = Q[j]
  }

  private upper(rot: Float32Array, dt: number, change: boolean): void {
    const { x, v, time } = this
    if (!change) this.t += dt
    const u = this.t / time
    const a = left(u)
    const c = swing(u) * time
    for (let b = BONE.spine1; b < FINGER_START; b++) {
      if (b >= BONE.thighL && b <= BONE.ballR) continue
      if (change) this.begin(b, dt)
      else if (this.fresh) this.settle(b, dt, 1)
      for (let j = 0; j < 3; j++) W[j] = x[b * 3 + j] * a + v[b * 3 + j] * c
      this.lay(rot, this.n0, b, W, 0)
    }
    if (u >= 1) this.time = 0
  }

  /** One limb. `speed` below 0: nothing new, only what is left. A cast's hand-over is the upper body's own, for the arms. */
  private limb(i: number, rot: Float32Array, dt: number, change: boolean, speed: number, stands: boolean): void {
    const { x, v, m0, m1, swinging, share } = this
    const leg = i < 2
    const first = FIRST[i]
    const last = LAST[i]
    // (the arms' `x` and `v` are taken by the upper body's hand-over: theirs lie behind all others)
    const own = leg ? 0 : FINGER_START * 3
    const up = !leg ? 1 : stands ? 0 : ramp(this.high[i], BLEND.low[0], BLEND.low[1])
    // (of a hand-over it takes its part when it was up as well: it has a way down to go)
    if (leg && change) share[i] = stands ? 0 : ramp(Math.max(this.high[i], this.was[i]), BLEND.low[0], BLEND.low[1])
    const w = 1 / (!leg ? BLEND.loose : stands ? BLEND.land : BLEND.soon + (BLEND.leg - BLEND.soon) * up)
    const e = Math.exp(-w * dt)
    let still = true
    for (let b = first; b <= last; b++) {
      const k = own + b * 3
      if (swinging[i]) {
        if (leg && this.fresh && !change) this.settle(b, dt, share[i])
        for (let j = k; j < k + 3; j++) {
          if (stands) v[j] = 0
          const s = (v[j] + w * x[j]) * dt
          x[j] = (x[j] + s) * e
          v[j] = (v[j] - w * s) * e
        }
      }
      if (speed >= 0 && !stands && b < first + 2) {
        // no faster than a stride: what is too much of it is left to go
        way(m0, b * 4, m1, b * 4)
        const most = limit(b - first + (leg ? 0 : 2), speed) * dt
        const l = Math.sqrt(V[0] * V[0] + V[1] * V[1] + V[2] * V[2])
        if (l > most) {
          for (let j = 0; j < 3; j++) W[j] = V[j]
          turned(W, 0, most / l, m1, b * 4)
          for (let j = 0; j < 4; j++) P[j] = Q[j]
          turned(x, k, 1, P, 0)
          way(Q, 0, m0, b * 4)
          for (let j = 0; j < 3; j++) x[k + j] = V[j]
          swinging[i] = 1
          this.made.held++
        }
      }
      if (leg && change && share[i] > 0) {
        for (let j = 0; j < 3; j++) W[j] = x[k + j]
        this.begin(b, dt)
        for (let j = 0; j < 3; j++) {
          x[k + j] = W[j] + (x[k + j] - W[j]) * share[i]
          v[k + j] *= share[i]
        }
        swinging[i] = 1
      }
      if (!swinging[i]) continue
      this.lay(rot, m0, b, x, k)
      for (let j = k; j < k + 3; j++) if (Math.abs(x[j]) > 5e-4 || Math.abs(v[j]) > 0.02) still = false
    }
    if (still && swinging[i]) {
      swinging[i] = 0
      x.fill(0, own + first * 3, own + (last + 1) * 3)
      v.fill(0, own + first * 3, own + (last + 1) * 3)
    }
  }

  /** The hips come to where they should be in a moment, not at once, and the ankles stay where they are. True: moved. */
  private hips(dt: number, change: boolean, held: boolean, graph: FullGraph, rest: RigRest): boolean {
    const { pose, rise } = this
    const raw = pose.hips[1]
    // (into a cast they are there by its strike as well)
    if (change) this.sink = Math.min(BLEND.hips, this.time / 5)
    const w = 1 / this.sink
    if (rise[3] !== 0 || rise[4] !== 0) {
      if (this.fresh && !change) rise[4] -= (raw - rise[2]) / dt
      const s = (rise[4] + w * rise[3]) * dt
      const e = Math.exp(-w * dt)
      rise[3] = (rise[3] + s) * e
      rise[4] = (rise[4] - w * s) * e
      if (Math.abs(rise[3]) < 5e-4 && Math.abs(rise[4]) < 0.01) {
        rise[3] = rise[4] = 0
        this.sink = BLEND.hips
      }
    }
    const most = BLEND.rise * dt
    if (change) {
      const v = (rise[0] - rise[1]) / this.dt
      rise[4] = v > 1 ? 1 : v < -1 ? -1 : v
      rise[3] = rise[0] + rise[4] * dt - raw
    } else if (held && Math.abs(raw - rise[2]) > most) rise[3] -= raw - rise[2] - (raw > rise[2] ? most : -most)
    rise[2] = raw
    if (rise[3] !== 0) {
      const { pos, turn } = placeJoints(J, pose, rest, FINGER_START)
      for (let i = 0; i < 2; i++) {
        const a = FIRST[i] + 2
        for (let j = 0; j < 3; j++) ANKLE[i][j] = pos[a * 3 + j]
        for (let j = 0; j < 4; j++) FOOT[i][j] = turn[a * 4 + j]
        if (!graph.legs.stands(i as 0 | 1)) {
          // a foot in the air goes along with them, down to the ground; up only as far as it is from being set down
          const by = rise[3] * rest.leg
          const ball = pos[LAST[i] * 3 + 1]
          const down = ball > this.floor ? this.floor - ball : 0
          ANKLE[i][1] += by > 0 ? by * ramp(ball, BLEND.low[0], BLEND.low[1]) : by > down ? by : down
          continue
        }
        if (rise[3] < 0) continue
        // no higher than the leg that stands is long
        const h = FIRST[i] * 3
        const dx = pos[h] - pos[a * 3]
        const dz = pos[h + 2] - pos[a * 3 + 2]
        const reach = this.long * this.long - dx * dx - dz * dz
        const room = reach > 0 ? (pos[a * 3 + 1] + Math.sqrt(reach) - pos[h + 1]) / rest.leg : 0
        if (rise[3] > room) rise[3] = room > 0 ? room : 0
      }
      pose.hips[1] = raw + rise[3]
      placeJoints(J, pose, rest, FINGER_START)
      for (let i = 0; i < 2; i++) solveLeg(pose, J, rest, i as 0 | 1, ANKLE[i], null, FOOT[i])
    }
    rise[1] = rise[0]
    rise[0] = pose.hips[1]
    return pose.hips[1] !== raw
  }

  /** How high the feet are in the pose as it came. */
  private measure(high: Float64Array, rest: RigRest): void {
    const { pos } = placeJoints(J, this.pose, rest, FINGER_START)
    for (let i = 0; i < 2; i++) high[i] = pos[LAST[i] * 3 + 1]
  }

  /** ... and were in the one shown last. */
  private before(rest: RigRest): void {
    const { rot, hips } = this.pose
    const now = hips[1]
    for (let i = 4; i < this.s1.length; i++) rot[i] = this.s1[i]
    hips[1] = this.rise[0]
    this.measure(this.was, rest)
    for (let i = 4; i < this.n0.length; i++) rot[i] = this.n0[i]
    hips[1] = now
  }

  /** On the way to where it should be a foot does not go through the ground: as much of the rest is dropped as it takes. */
  private stayAbove(rest: RigRest): void {
    const { swinging, high, x, v } = this
    for (let i = 0; i < 2; i++) {
      if (!swinging[i]) continue
      const least = high[i] < this.floor ? high[i] : this.floor
      for (let n = 0; n < 6; n++) {
        const { pos } = placeJoints(J, this.pose, rest, FINGER_START)
        if (pos[LAST[i] * 3 + 1] >= least - 1e-4) break
        for (let k = FIRST[i] * 3; k < (LAST[i] + 1) * 3; k++) {
          x[k] *= 0.75
          v[k] *= 0.75
        }
        for (let b = FIRST[i]; b <= LAST[i]; b++) this.lay(this.pose.rot, this.m0, b, x, b * 3)
      }
    }
  }

  /** Shoulders against the knees while a cast has the chest: the run goes on through the back. The hips and the legs are
   *  the graph's, and neck and head take it back, so the eyes stay where they look. */
  private against(dt: number, body: MotionBody, speed: number, legs: number): boolean {
    const T = BLEND.turn
    const { graph, rest } = body
    const { clip, t } = graph.shown
    const to = legs > 0 ? legs * ramp(speed, T.speed[0], T.speed[1]) : 0
    const step = dt / T.ease
    this.weight = to > this.weight + step ? this.weight + step : to < this.weight - step ? this.weight - step : to
    // (gone by the strike whatever it was on the way to)
    const w = this.weight * freeOfAim(t, clip && !clip.clip.loop ? clip.strike : 0)
    if (w < 1e-3) {
      this.turn = 0
      return false
    }
    const { rot } = this.pose
    const { pos, turn } = placeJoints(J, this.pose, rest, FINGER_START)
    const lead = (pos[BONE.calfR * 3 + 2] - pos[BONE.calfL * 3 + 2]) / rest.leg
    this.turn = (-T.most * w * lead) / Math.sqrt(lead * lead + 0.2)
    // Turns about the figure's own upright axis, each in its parent's space as that stood before any of them: they share
    // the axis, so what a parent has turned need not be taken into account.
    for (let b = BONE.spine2; b <= BONE.head; b++) {
      const by = this.turn * (b <= BONE.spine3 ? 0.5 : -0.5)
      const j = PARENT[b] * 4
      const x = turn[j]
      const y = turn[j + 1]
      const z = turn[j + 2]
      const r = turn[j + 3]
      W[0] = by * 2 * (x * y + z * r)
      W[1] = by * (1 - 2 * (x * x + z * z))
      W[2] = by * 2 * (y * z - x * r)
      turned(W, 0, 1, rot, b * 4)
      for (let k = 0; k < 4; k++) rot[b * 4 + k] = Q[k]
    }
    return true
  }
}
