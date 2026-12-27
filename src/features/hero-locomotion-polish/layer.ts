// The polish on one body: laid over the pose the motion library has just finished, the way the ready stances and the
// emotes are (src/character/stances/player.ts), before anything of it is drawn. The feet stay where the library planted
// them: hips and trunk move, and the legs are solved back onto the same spots.
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { ramp, quatAxis, quatCopy, quatMul, smooth, springTo, type Spring } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import { Clearance } from './clearance.ts'
import { POLISH, Settle, heelRoll, hipTurn, pushLean, roomFor, turnBank } from './rules.ts'

/** Where the figure is and how fast it goes (`MotionDrive.place`). */
export interface Place {
  x: number
  z: number
  yaw: number
  vx: number
  vz: number
  ground: (x: number, z: number) => number
}

const J = makeJoints()
const P = J.pos
/** where each ankle goes, and how its foot is turned (figure space) */
const FEET = [new Float32Array(3), new Float32Array(3)]
const TURNS = [new Float32Array(4), new Float32Array(4)]
/** a leg may come this much short (m) before the hips come down for it */
const SHORT = 0.0015
const Q = new Float32Array(4)
const spring = (): Spring => ({ x: 0, v: 0 })
/** at most this fast is a change of speed and not a jump to another place (m/s2) */
const WILD = 60

export class LocomotionLayer {
  readonly arms = new Clearance()
  readonly settle = new Settle()
  /** radians added now: ahead, to the left, the hips' turn; 0..1: how much of the polish is on */
  readonly now = { lean: 0, bank: 0, hips: 0, heels: [0, 0] as [number, number], weight: 0 }
  private readonly vx = spring()
  private readonly vz = spring()
  private readonly lean = spring()
  private readonly bank = spring()
  private readonly leans = [this.lean, this.bank]
  private ux = 0
  private uz = 1
  private fade = 0
  private fresh = true

  reset(): void {
    for (const s of [this.vx, this.vz, this.lean, this.bank]) s.x = s.v = 0
    this.settle.reset()
    this.arms.reset()
    this.fade = 0
    this.fresh = true
  }

  /** After the library's own update of this body: true when the pose was changed (and written again). */
  update(dt: number, body: MotionBody, place: Place): boolean {
    if (!(dt > 0)) return false
    const { graph, rest } = body
    const p = graph.pose
    const on = POLISH.states.test(graph.state)
    this.fade = on ? Math.min(1, this.fade + dt / POLISH.fade) : Math.max(0, this.fade - dt / POLISH.fade)
    const w = smooth(this.fade)
    const speed = this.feel(dt, place)
    this.now.weight = w
    if (w <= 0) {
      this.arms.reset()
      return false
    }
    const moved = this.carry(p, body, place, w, speed)
    // (cloth swings on when the body changes its speed)
    const swing = Math.abs(this.lean.x) / POLISH.most.brake + Math.max(0, this.settle.now)
    const cleared = this.arms.keep(p, rest, graph.loose, dt, w, swing)
    if (moved || cleared) body.write(p, graph.loose)
    return moved || cleared
  }

  /** The push the feet give, and what the body makes of it. */
  private feel(dt: number, place: Place): number {
    const { vx, vz, lean, bank } = this
    if (this.fresh) {
      vx.x = place.vx
      vz.x = place.vz
      this.fresh = false
    }
    springTo(vx, place.vx, POLISH.felt, dt)
    springTo(vz, place.vz, POLISH.felt, dt)
    const v = Math.sqrt(vx.x * vx.x + vz.x * vz.x)
    // (standing it still knows which way it went)
    if (v > 0.3) {
      this.ux = vx.x / v
      this.uz = vz.x / v
    }
    const a = Math.sqrt(vx.v * vx.v + vz.v * vz.v)
    const k = a > WILD ? WILD / a : 1
    const along = (vx.v * this.ux + vz.v * this.uz) * k
    const left = (vx.v * this.uz - vz.v * this.ux) * k
    springTo(lean, pushLean(along), POLISH.ease, dt)
    springTo(bank, turnBank(left) * ramp(v, 0.5, 2.5), POLISH.ease, dt)
    // (at rest it is over, and not a number that goes on getting smaller)
    for (const s of this.leans) if (Math.abs(s.x) < 1e-6 && Math.abs(s.v) < 1e-6) s.x = s.v = 0
    this.settle.step(dt, Math.sqrt(place.vx * place.vx + place.vz * place.vz))
    return v
  }

  private carry(p: Pose, body: MotionBody, place: Place, w: number, v: number): boolean {
    const { rest } = body
    const { now } = this
    const { leg } = rest
    placeJoints(J, p, rest, BONE.armR + 1)
    // the run in the figure's own space (left, ahead)
    const sin = Math.sin(place.yaw)
    const cos = Math.cos(place.yaw)
    const rx = this.ux * cos - this.uz * sin
    const rz = this.ux * sin + this.uz * cos
    const hip = BONE.pelvis * 3
    const neck = BONE.neck * 3
    const up = P[neck + 1] - P[hip + 1] || 1
    const tx = Math.atan2(P[neck] - P[hip], up)
    const tz = Math.atan2(P[neck + 2] - P[hip + 2], up)
    now.lean = roomFor(this.lean.x, tx * rx + tz * rz) * w
    now.bank = roomFor(this.bank.x, tx * rz - tz * rx) * w
    // somebody who runs sideways or backward has their hips turned for it already
    const forward = Math.max(0, rz)
    const ahead = forward * forward * ramp(v, 0.4, 1.4) * w
    now.hips = ahead * hipTurn((P[BONE.calfR * 3 + 2] - P[BONE.calfL * 3 + 2]) / leg)
    const settle = this.settle.now * w
    const heels = this.heels(body, place, v, ahead)
    const x = now.lean * rx + now.bank * rz
    const z = now.lean * rz - now.bank * rx + settle * POLISH.settle.nod
    const tilt = Math.sqrt(x * x + z * z)
    if (tilt < 1e-4 && Math.abs(now.hips) < 1e-4 && Math.abs(settle) < 1e-3 && !heels) return false

    if (tilt >= 1e-4) {
      const ax = z / tilt
      const az = -x / tilt
      turnBone(p, BONE.pelvis, ax, 0, az, tilt * 0.45)
      turnBone(p, BONE.spine1, ax, 0, az, tilt * 0.3)
      turnBone(p, BONE.spine2, ax, 0, az, tilt * 0.25)
      // the eyes stay level
      turnBone(p, BONE.neck, ax, 0, az, -tilt * POLISH.level * 0.5)
      turnBone(p, BONE.head, ax, 0, az, -tilt * POLISH.level * 0.5)
      p.hips[0] += x * POLISH.hips
      p.hips[2] += z * POLISH.hips
    }
    if (now.hips) {
      turnBone(p, BONE.pelvis, 0, 1, 0, now.hips)
      const counter = -now.hips / 3
      turnBone(p, BONE.spine1, 0, 1, 0, counter)
      turnBone(p, BONE.spine2, 0, 1, 0, counter)
      turnBone(p, BONE.spine3, 0, 1, 0, counter)
    }
    p.hips[1] -= (Math.max(0, settle) * POLISH.settle.down) / leg
    // the feet where they were; a leg that is too short for it takes the hips down
    for (let n = 0; n < 3; n++) {
      placeJoints(J, p, rest, BONE.ballR + 1)
      const short = Math.max(
        solveLeg(p, J, rest, 0, FEET[0], null, TURNS[0]),
        solveLeg(p, J, rest, 1, FEET[1], null, TURNS[1]),
      )
      if (short < SHORT) break
      p.hips[1] -= (short * 1.15) / leg
    }
    return true
  }

  /** Notes where the feet stand; true when a heel is to come down first (its ankle turns about the heel). */
  private heels(body: MotionBody, place: Place, v: number, ahead: number): boolean {
    const { rest } = body
    let any = false
    const sin = Math.sin(place.yaw)
    const cos = Math.cos(place.yaw)
    for (let i = 0; i < LEG_BONES.length; i++) {
      const b = LEG_BONES[i]
      const a = b.foot * 3
      const c = b.ball * 3
      const to = FEET[i]
      for (let k = 0; k < 3; k++) to[k] = P[a + k]
      quatCopy(TURNS[i], 0, J.turn, b.foot * 4)
      this.now.heels[i] = 0
      const fore = (P[a + 2] - P[BONE.pelvis * 3 + 2]) / rest.leg
      if (ahead < 0.01 || fore < POLISH.heel.ahead[0]) continue
      const dx = P[c] - P[a]
      const dz = P[c + 2] - P[a + 2]
      const l = Math.sqrt(dx * dx + dz * dz)
      // (a foot that points nearly straight down is on its way through the air)
      if (l < rest.ankle * 0.5) continue
      const ga = place.ground(place.x + P[a] * cos + P[a + 2] * sin, place.z - P[a] * sin + P[a + 2] * cos)
      const gc = place.ground(place.x + P[c] * cos + P[c + 2] * sin, place.z - P[c] * sin + P[c + 2] * cos)
      const dy = P[c + 1] - P[a + 1]
      const rise = rest.ball - rest.ankle
      const flat = Math.atan2(rise, Math.sqrt(Math.max(1e-6, dx * dx + dz * dz + dy * dy - rise * rise)))
      const pitch = Math.atan2(dy, l) - Math.atan2(gc - ga, l) - flat
      const high = Math.max(0, Math.min(P[a + 1] - rest.ankle - ga, P[c + 1] - rest.ball - gc) + place.ground(place.x, place.z)) / rest.leg
      const e = heelRoll(v, pitch, fore, high) * ahead
      if (e < 1e-3) continue
      any = true
      this.now.heels[i] = e
      // toes up, about the heel: the ankle goes back and a little up or down with it
      const ux = dx / l
      const uz = dz / l
      const hy = rest.ankle
      const hf = HEEL
      // (heel to ankle, now and turned: `hy` over it and `hf` ahead of it on a flat foot)
      const s0 = Math.sin(pitch)
      const c0 = Math.cos(pitch)
      const s1 = Math.sin(pitch + e)
      const c1 = Math.cos(pitch + e)
      const f = hf * c1 - hy * s1 - (hf * c0 - hy * s0)
      to[0] += ux * f
      to[1] += hf * s1 + hy * c1 - (hf * s0 + hy * c0)
      to[2] += uz * f
      quatAxis(Q, 0, uz, 0, -ux, -e)
      quatMul(TURNS[i], 0, Q, 0, TURNS[i], 0)
    }
    return any
  }
}
/** from the ankle back to the heel's edge (m, `FOOT.heel` in motion-legs.ts) */
const HEEL = 0.045
