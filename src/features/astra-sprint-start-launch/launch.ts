import type { Quaternion } from 'three'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START, PARENT } from '../../game/motion-rig.ts'

type Stride = FullGraph & { readonly phase: number }
const rad = Math.PI / 180

/** A short overlay on the solved player pose. The graph owns time, travel and contact events. */
export class Launch {
  private readonly bones = new Array<Quaternion | undefined>(FINGER_START)
  private readonly joints = makeJoints()
  private readonly pitch = new Float64Array(FINGER_START)
  private readonly ankle = new Float32Array(3)
  private speed = 0
  private running = false
  private age = 1
  private release = 1
  private support = -1
  private x = 0
  private z = 0

  bind(drive: MotionDrive | null): void {
    for (let i = BONE.spine1; i < FINGER_START; i++)
      this.bones[i] = drive?.body.root.getObjectByName(BONES[i])?.quaternion
    this.reset()
  }

  private reset(): void {
    this.age = this.release = 1
    this.running = false
    this.speed = 0
    this.support = -1
    this.pitch.fill(0)
  }

  step(drive: MotionDrive, s: CaptainState, dt: number, sprint: boolean, home: boolean): void {
    const { body, place } = drive
    const { rest } = body
    const { legs, state, pose, phase } = body.graph as Stride
    if (!legs || dt > 0.1 || !s.grounded || !s.alive || s.flying || s.dodging || s.sliding ||
        s.stunned || s.staggered || s.downT >= 0 || s.dashT >= 0) {
      this.reset()
      return
    }
    const { vx, vz, yaw } = place
    const v = Math.sqrt(vx * vx + vz * vz)
    const last = this.speed
    this.speed = v
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const forward = vx * sin + vz * cos
    const terrain = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy)) / rest.leg
    const run = terrain < 0.1 && sprint && v > 0.35 && forward > 0.8 * v && !drive.casting && !s.charging &&
      !s.crouching && !s.blocking && s.comboStep < 0 && (state === 'start' || state === 'loco')
    if (run && !this.running && last < 2.5 && v > last && v < 4.6) {
      this.age = 0
      this.release = 0
    }
    this.running = run
    if (!run) {
      this.age = 1
      this.support = -1
    }
    if (this.age >= 1 && this.release >= 1) {
      // Remember the last loaded ball in world space. Both locks can
      // disappear as the graph switches from standing to the first stride.
      this.support = -1
      if (!sprint && v < 2.5) {
        const b = legs.balls
        const side = legs.stands(1) && (!legs.stands(0) || b[5] < b[2]) ? 1 : 0
        if (legs.stands(side)) {
          this.support = side
          const i = side * 3
          this.x = place.x + b[i] * cos + b[i + 2] * sin
          this.z = place.z - b[i] * sin + b[i + 2] * cos
        }
      }
      return
    }

    const end = home ? 0.83 : 0.68
    this.age += dt
    const t = this.age
    if (t >= end && run) {
      this.age = this.release = 1
      this.support = -1
      return
    }
    const p = placeJoints(this.joints, pose, rest, FINGER_START).pos
    const angles = this.pitch
    let solved = -1
    let fade = 1
    if (!run) {
      // Release the previous offsets over the incoming action, without
      // steering its legs or targeting its hands.
      this.release = Math.min(1, this.release + dt / 0.1)
      fade = ramp(this.release, 1, 0)
      if (!fade) return
      if (legs.stands(0)) angles[BONE.thighL] = angles[BONE.calfL] = 0
      if (legs.stands(1)) angles[BONE.thighR] = angles[BONE.calfR] = 0
    } else {
      const weight = ramp(t, 0, 0.11) * ramp(t, end, 0.26) * ramp(forward / v, 0.8, 0.97) *
        ramp(terrain, 0.1, 0.025)
      // Measure the existing drive first. The Match start clip already
      // leans deeply, whereas the yard straightens up before footfall.
      const h = BONE.pelvis * 3, n = BONE.neck * 3
      const lean = Math.atan2(p[n + 2] - p[h + 2], p[n + 1] - p[h + 1])
      const targetLean = (31 - 6 * ramp(t, 0.12, 0.56)) * rad
      const tilt = (targetLean - lean) * weight * 1.25
      angles[BONE.spine1] = tilt * 0.7
      angles[BONE.spine2] = tilt * 0.3
      angles[BONE.neck] = -tilt * 0.84
      const pump = weight * ramp(v, 5.1, 3.6)
      for (let i = 0; i < 2; i++) {
        const leg = LEG_BONES[i]
        const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
        const a = leg.foot * 3, b = leg.ball * 3
        if (this.support === i) {
          const height = (p[b + 1] - rest.ball) / rest.leg
          const keep = ramp(height, 0.115, 0.025) * ramp(terrain, 0.1, 0.025) *
            (home ? ramp(t, 0.27, 0.19) : ramp(t, 0.125, 0.055))
          if (!keep || u > 0.55) this.support = -1
          else {
            const x = this.x - place.x, z = this.z - place.z
            this.ankle[0] = p[a] + keep * (x * cos - z * sin - p[b])
            this.ankle[1] = p[a + 1] + (home || legs.stands(i as 0 | 1) ? 0 : 0.065 * rest.leg * 4 * keep * (1 - keep))
            this.ankle[2] = p[a + 2] + keep * (x * sin + z * cos - p[b + 2])
            solved = i
            solveLeg(pose, this.joints, rest, i as 0 | 1, this.ankle)
          }
        }

        // Lift the free thigh early. Keep the shin's pitch as the knee
        // drives forward so the foot comes under it instead of kicking out.
        const hip = leg.thigh * 3, knee = leg.calf * 3
        const thigh = Math.atan2(p[knee + 2] - p[hip + 2], p[hip + 1] - p[knee + 1])
        const free = legs.stands(i as 0 | 1) || this.support === i ? 0 : weight
        const lift = ramp(u, 0.56, 0.77) * ramp(u, 0.995, 0.86) * ramp(legs.feet[i].since + dt, 0, 0.05)
        // Late toe-off at a walk can leave just one frame to extend.
        // Follow the trailing thigh only once the sole has cleared ground.
        const push = ramp(u, 0.25, 0.36) * ramp(u, 0.52, 0.4) *
          ramp((p[b + 1] - rest.ball) / rest.leg, 0.012, 0.055) * ramp(thigh, 0, -18 * rad)
        const driveAngle = free * (Math.min(0, thigh - 78 * rad) * lift + Math.max(0, thigh + 38 * rad) * push)
        angles[leg.thigh] = driveAngle
        angles[leg.calf] = -driveAngle

        // Opposite shoulder leads. Hand the arms back as the full sprint
        // stroke arrives, cancelling only the added trunk rotation.
        const arm = i === 0 ? BONE.armL : BONE.armR
        const j = arm * 3
        const upper = Math.atan2(p[j + 5] - p[j + 2], p[j + 1] - p[j + 4])
        const lower = Math.atan2(p[j + 8] - p[j + 5], p[j + 4] - p[j + 7])
        const target = (-31 + 65 * Math.cos((u - 0.31) * 2 * Math.PI)) * rad
        angles[arm] = (upper - target) * pump - tilt
        angles[arm + 1] = (lower - upper - 86 * rad) * pump
      }
    }

    // Pitch about figure X expressed in each parent's original frame.
    // All corrections share the axis, so one joint pass suffices.
    const r = pose.rot, world = this.joints.turn
    for (let bone = BONE.spine1; bone < FINGER_START; bone++) {
      // Mirror the delta onto the already eased rig. Rewriting the full
      // body here would run arm easing and cloth processing twice.
      const q = this.bones[bone]
      if (solved >= 0 && bone >= LEG_BONES[solved].thigh && bone <= LEG_BONES[solved].foot)
        q?.fromArray(r, bone * 4)
      if (!angles[bone]) continue
      const j = PARENT[bone] * 4, k = bone * 4
      const x = world[j], y = world[j + 1], z = world[j + 2], w = world[j + 3]
      const half = angles[bone] * fade * 0.5
      const sn = Math.sin(half), c = Math.cos(half)
      const dx = sn * (1 - 2 * (y * y + z * z))
      const dy = 2 * sn * (x * y - w * z)
      const dz = 2 * sn * (x * z + w * y)
      const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
      r[k] = c * rx + dx * rw + dy * rz - dz * ry
      r[k + 1] = c * ry + dy * rw + dz * rx - dx * rz
      r[k + 2] = c * rz + dz * rw + dx * ry - dy * rx
      r[k + 3] = c * rw - dx * rx - dy * ry - dz * rz
      if (q) q.set(
        c * q.x + dx * q.w + dy * q.z - dz * q.y,
        c * q.y + dy * q.w + dz * q.x - dx * q.z,
        c * q.z + dz * q.w + dx * q.y - dy * q.x,
        c * q.w - dx * q.x - dy * q.y - dz * q.z,
      )
    }
  }
}
