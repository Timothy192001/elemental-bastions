import type { Quaternion } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START, PARENT } from '../../game/motion-rig.ts'

type Cycle = FullGraph & { readonly phase: number; readonly duty: number }
const rad = Math.PI / 180

/** One player. The graph has already written the stride and the airborne
 * layer. Update just the changed bones and keep the same local turns in
 * the pose for later cloth and combat writes. */
export class SprintPose {
  private readonly joints = makeJoints()
  private readonly bones = new Array<Quaternion | undefined>(FINGER_START)
  private readonly pitch = new Float64Array(FINGER_START)
  private readonly tuck = new Float64Array(FINGER_START)

  bind(body: MotionBody): void {
    for (let i = 1; i < FINGER_START; i++) this.bones[i] = body.root.getObjectByName(BONES[i])?.quaternion
  }

  clear(): void {
    this.bones.fill(undefined)
  }

  apply(body: MotionBody, weight: number): void {
    const { legs, phase, duty, pose } = body.graph as Cycle
    if (!legs || !(phase >= 0 && phase < 1 && duty > 0 && duty < 0.4)) return
    const slope = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
    weight *= ramp(slope / body.rest.leg, 0.1, 0.025)
    if (!weight) return
    const p = placeJoints(this.joints, pose, body.rest, FINGER_START).pos
    // Open the chest as the knees pass, lean into full separation.
    // Leave the pelvis and sight line alone.
    const split = Math.abs(p[BONE.calfL * 3 + 2] - p[BONE.calfR * 3 + 2])
    const chest = (-4.6 + 3.4 * ramp(split / body.rest.leg, 0, 0.7)) * rad * weight
    const { pitch, tuck } = this
    pitch.fill(0)
    pitch[BONE.spine1] = chest
    pitch[BONE.neck] = -chest

    for (let i = 0; i < 2; i++) {
      const arm = i === 0 ? BONE.armL : BONE.armR
      const a = arm * 3, e = a + 3, h = e + 3
      const dx = p[e] - p[a], dy = p[e + 1] - p[a + 1], dz = p[e + 2] - p[a + 2]
      // Compress the existing backswing more than the forward stroke.
      // Rotate around the forearm to draw the elbow in without changing
      // its angle or sending the wrist across the chest.
      const upper = Math.atan2(dz, -dy)
      const pump = upper * (0.15 + 0.13 * ramp(upper, 0, -75 * rad))
      const flare = Math.atan2(dx, Math.sqrt(dy * dy + dz * dz))
      const side = i === 0 ? 1 : -1
      const inward = Math.max(0, side * flare - 0.3)
      tuck[arm] = -side * inward * weight
      pitch[arm] = pump * weight - chest
      // Clear the sash on the return stroke. Carry the forearm outward
      // around the upper arm, keeping the elbow close to a right angle.
      const near = ramp(upper, 0, -40 * rad)
      const width = side * p[h] / body.rest.leg - 0.27 * inward
      tuck[arm + 1] = -side * Math.min(0.52, Math.max(0, 0.33 - width) * 3.7) * near * weight

      if (legs.stands(i as 0 | 1)) continue
      const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
      // Finish the hip extension after release, then let the heel come
      // through under a folded knee. Hand back well before touchdown.
      const push = ramp(u, duty, 0.345) * ramp(u, 0.475, 0.345)
      const fold = ramp(u, 0.54, 0.63) * ramp(u, 0.8, 0.68)
      if (!push && !fold) continue
      const thigh = i === 0 ? BONE.thighL : BONE.thighR
      const t = thigh * 3, k = t + 3, f = k + 3
      const hip = Math.atan2(p[k + 2] - p[t + 2], p[t + 1] - p[k + 1])
      const shin = Math.atan2(p[f + 2] - p[k + 2], p[k + 1] - p[f + 1])
      const free = weight * ramp(legs.feet[i].since, 0, 0.04)
      const extension = (hip + 44 * rad) * push * free
      const lower = ((shin + 54 * rad) * push - 8 * rad * fold) * free
      pitch[thigh] = extension
      pitch[thigh + 1] = lower - extension
      pitch[thigh + 2] = -lower
    }

    // Each pitch above already discounts its parent's pitch. Express the
    // correction in the original parent frame, preserving the eased bones.
    const r = pose.rot
    for (let b = BONE.spine1; b < FINGER_START; b++) {
      const q = this.bones[b]
      if (!q || (!pitch[b] && !tuck[b])) continue
      // Compose the pitch and tuck inline. Passing the components through
      // general rotation helpers boxes numbers for each joint on Node 22.
      const sn = Math.sin(0.5 * pitch[b]), c = Math.cos(0.5 * pitch[b])
      let x = sn, y = 0, z = 0, w = c
      if (tuck[b]) {
        const e = (b === BONE.armL || b === BONE.armR ? b + 1 : b - 1) * 3, h = e + 3
        const ax = p[h] - p[e], ay = p[h + 1] - p[e + 1], az = p[h + 2] - p[e + 2]
        const d = Math.sin(0.5 * tuck[b]) / (Math.sqrt(ax * ax + ay * ay + az * az) || 1)
        const cw = Math.cos(0.5 * tuck[b])
        x = sn * cw + c * ax * d
        y = (c * ay - sn * az) * d
        z = (c * az + sn * ay) * d
        w = c * cw - sn * ax * d
      }
      // Inverse parent rotates the vector part of the correction.
      const j = PARENT[b] * 4, world = this.joints.turn
      const px = world[j], py = world[j + 1], pz = world[j + 2], pw = world[j + 3]
      const tx = 2 * (py * z - pz * y), ty = 2 * (pz * x - px * z), tz = 2 * (px * y - py * x)
      x += py * tz - pz * ty - pw * tx
      y += pz * tx - px * tz - pw * ty
      z += px * ty - py * tx - pw * tz
      const k = b * 4
      const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
      r[k] = w * rx + x * rw + y * rz - z * ry
      r[k + 1] = w * ry + y * rw + z * rx - x * rz
      r[k + 2] = w * rz + z * rw + x * ry - y * rx
      r[k + 3] = w * rw - x * rx - y * ry - z * rz
      const bx = q.x, by = q.y, bz = q.z, bw = q.w
      q.set(w * bx + x * bw + y * bz - z * by, w * by + y * bw + z * bx - x * bz,
        w * bz + z * bw + x * by - y * bx, w * bw - x * bx - y * by - z * bz)
    }
  }
}
