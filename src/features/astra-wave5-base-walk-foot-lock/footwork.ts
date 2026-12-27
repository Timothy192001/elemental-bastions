import type { CaptainState } from '../../game/captain.ts'
import { samplePose } from '../../game/motion-clip.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES, REACH, solveLeg } from '../../game/motion-legs.ts'
import { mix, quatAxis, quatInvMul, quatMix, quatMul, ramp } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints, restPose, turnBone } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import { MOVE } from '../../game/move.ts'

type Stride = FullGraph & { readonly phase: number }
const hip = BONE.pelvis * 3
const neck = BONE.neck * 3
const heel = 0.18 // radians at the trailing ankle

export class Footwork {
  private readonly joints = makeJoints()
  private readonly flat = makeJoints()
  private readonly bind = makePose()
  private readonly target = new Float32Array(3)
  private readonly turn = new Float32Array(4)
  private readonly axis = new Float32Array(4)
  private readonly hint = new Float32Array([0, 0, 1])
  private readonly x = new Float64Array(2)
  private readonly z = new Float64Array(2)
  private supportX = 0
  private supportZ = 0
  private sprint = false
  private age = 0
  private lead = -1
  private yaw = 0

  constructor() { this.reset() }

  reset(): void {
    this.x.fill(NaN)
    this.sprint = false
    this.age = 0
    this.lead = -1
  }

  step(drive: MotionDrive, dt: number, s: CaptainState, home: boolean, reduced: boolean): boolean {
    const graph = drive.body.graph as Stride
    const state = graph.state
    if (dt > 0.1 || !s.alive || !s.grounded || s.flying || s.dodging || s.sliding || s.crouching ||
        s.blocking || s.charging || s.stunned || s.staggered || s.pounding || s.downT >= 0 || s.dashT >= 0 ||
        s.comboStep >= 0 || drive.casting || (state !== 'loco' && state !== 'stop' && state !== 'idle')) {
      this.reset()
      return false
    }
    const p = drive.place
    const speed = Math.sqrt(p.vx * p.vx + p.vz * p.vz)
    const ahead = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw)
    const feet = graph.legs.feet
    const slope = Math.max(Math.abs(feet[0].gy), Math.abs(feet[1].gy)) / drive.body.rest.leg
    if (home && s.calm && state === 'loco' && !p.sprint && speed > 0.15 && speed < 2.1 &&
        ahead > speed * 0.85 && slope < 0.08 && graph.phase >= 0 && graph.phase < 1) {
      const weight = ramp(speed, 0.15, 0.45) * ramp(speed, 2.1, 1.65) *
        ramp(ahead / speed, 0.85, 0.98) * ramp(slope, 0.08, 0.02)
      return this.walk(drive, graph.phase, weight)
    }

    if (!home && !reduced && slope < 0.06) {
      if (state === 'loco') {
        this.reset()
        this.sprint = speed > 4.8 && ahead > speed * 0.85 && (p.sprint || speed > 6.4)
        this.yaw = p.yaw
        return false
      }
      if (this.sprint && (state === 'stop' || this.age > 0) && p.wishX * p.wishX + p.wishZ * p.wishZ < 0.02 &&
          Math.cos(p.yaw - this.yaw) > 0.94 && this.age < 0.82) {
        this.age += dt
        return this.brake(drive, speed, dt)
      }
    }
    this.reset()
    return false
  }

  private walk(drive: MotionDrive, phase: number, weight: number): boolean {
    const { rest, graph } = drive.body
    const p = drive.place
    const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw)
    const pos = placeJoints(this.joints, graph.pose, rest, BONE.ballR + 1).pos
    let changed = false
    for (let i = 0; i < 2; i++) {
      const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
      const leg = LEG_BONES[i]
      const b = leg.ball * 3, a = leg.foot * 3
      // The clip briefly unweights the sole under the body. Keep the same
      // world point across that gap, through the heel rising on the ball.
      if (u < 0.07 || u >= 0.7) this.x[i] = NaN
      else if (!Number.isFinite(this.x[i])) {
        this.x[i] = p.x + pos[b] * cs + pos[b + 2] * sn
        this.z[i] = p.z - pos[b] * sn + pos[b + 2] * cs
      }
      const hold = weight * ramp(u, 0.68, 0.55)
      const lift = weight * ramp(u, 0.535, 0.66) * ramp(u, 0.98, 0.86) * 0.035 * rest.leg
      const to = this.target
      to[0] = pos[a]
      to[1] = pos[a + 1] + lift
      to[2] = pos[a + 2]
      if (Number.isFinite(this.x[i])) {
        const dx = this.x[i] - p.x, dz = this.z[i] - p.z
        to[0] += (dx * cs - dz * sn - pos[b]) * hold
        to[2] += (dx * sn + dz * cs - pos[b + 2]) * hold
      } else if (!lift) continue
      // At full extension roll the heel up around the planted ball.
      // The ankle moves up AND forward while the toes keep their pitch.
      // Only spend the part of the leg the shared solver can reach.
      const h = leg.thigh * 3
      const ox = pos[a] - pos[h], oy = pos[a + 1] - pos[h + 1], oz = pos[a + 2] - pos[h + 2]
      const len = rest.leg * REACH.full * (1 - REACH.soft)
      const limit = Math.max(ox * ox + oy * oy + oz * oz, len * len)
      const tx = to[0] - pos[h], ty = to[1] - pos[h + 1], tz = to[2] - pos[h + 2]
      const excess = tx * tx + ty * ty + tz * tz - limit
      const y = pos[a + 1] - pos[b + 1], z = pos[a + 2] - pos[b + 2]
      const lever = ty * z - tz * y
      const roll = excess > 0 && lever > 0.02 ? Math.min(0.33, excess / (2 * lever)) : 0
      if (roll > 0) {
        const sin = Math.sin(roll), cos = Math.cos(roll) - 1
        to[1] += y * cos - z * sin
        to[2] += z * cos + y * sin
        quatAxis(this.axis, 0, 1, 0, 0, roll)
        quatMul(this.turn, 0, this.axis, 0, this.joints.turn, leg.foot * 4)
        quatInvMul(graph.pose.rot, leg.ball * 4, this.turn, 0, this.joints.turn, leg.ball * 4)
      }
      const dz = to[2] - pos[h + 2]
      to[1] = Math.max(to[1], pos[h + 1] - Math.sqrt(Math.max(0, limit - tx * tx - dz * dz)))
      solveLeg(graph.pose, this.joints, rest, i as 0 | 1, to, null, roll > 0 ? this.turn : null)
      changed = true
    }
    return changed
  }

  private brake(drive: MotionDrive, speed: number, dt: number): boolean {
    const { rest, graph } = drive.body
    const pose = graph.pose, p = drive.place
    const t = this.age
    const w = ramp(t, 0, 0.14) * ramp(t, 0.68, 0.4)
    const pos = placeJoints(this.joints, pose, rest, BONE.ballR + 1).pos
    const pitch = Math.atan2(pos[neck + 2] - pos[hip + 2], pos[neck + 1] - pos[hip + 1])
    const lean = (0.215 - pitch) * w
    turnBone(pose, BONE.spine1, 1, 0, 0, lean)
    turnBone(pose, BONE.neck, 1, 0, 0, -lean * 0.8)
    turnBone(pose, BONE.armL, 0, 0, 1, 0.18 * w)
    turnBone(pose, BONE.armR, 0, 0, 1, -0.18 * w)

    const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw)
    // Read the split in the actual (possibly mirrored) stop clip. The
    // trailing ankle can still be ahead during the first few blended ticks.
    if (this.lead < 0) {
      const clip = graph.shown.clip?.clip
      if (!clip) return true
      samplePose(this.bind, clip, clip.duration / 3)
      const split = placeJoints(this.flat, this.bind, rest, BONE.ballR + 1).pos
      this.lead = split[BONE.footL * 3 + 2] > split[BONE.footR * 3 + 2] ? 0 : 1
      placeJoints(this.flat, restPose(this.bind, rest), rest, BONE.ballR + 1)
      const b = LEG_BONES[1 - this.lead].ball * 3
      this.supportX = p.x + cs * pos[b] + sn * pos[b + 2]
      this.supportZ = p.z - sn * pos[b] + cs * pos[b + 2]
    }
    // Estimate the distance left in the last step. Freeze both marks
    // before contact, even as the player continues to travel over them.
    const left = Math.max(0, 0.5 * speed * (speed / MOVE.stopMin - dt))
    const depth = 0.156 + 0.034 * ramp(t, 0.16, 0.29)
    const load = ramp(t, 0, 0.095) * ramp(t, 0.65, 0.38)
    const rise = Math.max(0, -depth - pose.hips[1]) * load
    const shift = (-0.035 - pose.hips[2]) * load
    pose.hips[1] += rise
    pose.hips[2] += shift
    placeJoints(this.joints, pose, rest, BONE.ballR + 1)
    for (let i = 0; i < 2; i++) {
      const front = i === this.lead
      const leg = LEG_BONES[i]
      const a = leg.foot * 3, q = leg.foot * 4
      const reach = (front ? 0.31 : -0.47) * rest.leg
      const side = (i === 0 ? 0.16 : -0.16) * rest.leg
      if (!Number.isFinite(this.x[i]) || speed > 4.2) {
        this.x[i] = p.x + cs * side + sn * (reach + left)
        this.z[i] = p.z - sn * side + cs * (reach + left)
      }
      const dx = this.x[i] - p.x, dz = this.z[i] - p.z
      const release = front ? ramp(t, 0.43, 0.61) : ramp(t, 0.61, 0.81)
      // Push off the original support, move it only once the lead
      // boot takes the load, then step back into guard one foot at a time.
      const plant = front ? ramp(t, 0.04, 0.12) * ramp(speed, 6.8, 3.8) : ramp(t, 0.14, 0.238)
      const k = plant * (1 - release)
      if (release >= 1) continue
      const to = this.target
      const support = front ? 0 : (1 - plant) * ramp(t, 0, 0.03)
      const forward = pos[a + 2] - shift * rest.leg
      to[0] = mix(pos[a], dx * cs - dz * sn, k)
      to[2] = mix(forward, dx * sn + dz * cs, k)
      if (support > 0) {
        // Convert the old contact point to an ankle target with the heel up.
        const b = leg.ball * 3, f = this.flat.pos
        const x = this.supportX - p.x, z = this.supportZ - p.z
        const span = (f[b + 2] - f[a + 2]) * Math.cos(heel) + (f[b + 1] - f[a + 1]) * Math.sin(heel)
        to[0] += (x * cs - z * sn - f[b] + f[a] - pos[a]) * support
        to[2] += (x * sn + z * cs - span - forward) * support
      }
      to[1] = mix(pos[a + 1] - rise * rest.leg, rest.ankle + (front ? 0 : 0.044) * rest.leg, k + support) +
        rest.leg * (0.23 * release * (1 - release) + (front ? 0.21 : 0.22) * plant * (1 - plant))
      if (front) to[1] += rest.leg * 0.065 * ramp(t, 0, 0.03) * ramp(t, 0.135, 0.07)
      quatAxis(this.axis, 0, 1, 0, 0, front ? 0 : heel)
      quatMul(this.turn, 0, this.axis, 0, this.flat.turn, q)
      quatMix(this.turn, 0, this.joints.turn, q, this.turn, 0, k + support)
      quatMix(pose.rot, leg.ball * 4, pose.rot, leg.ball * 4, rest.turn, leg.ball * 4, k + support)
      this.hint[0] = side
      solveLeg(pose, this.joints, rest, i as 0 | 1, to, k > 0 ? this.hint : null, this.turn)
    }
    return true
  }
}
