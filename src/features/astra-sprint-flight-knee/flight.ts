import type { Object3D } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, PARENT } from '../../game/motion-rig.ts'
import type { MotionPlace } from '../../game/motion-types.ts'

type Stride = FullGraph & { readonly phase: number; readonly duty: number }
const joints = makeJoints()
const ankle = new Float32Array(3)
const rad = Math.PI / 180

export class Flight {
  private planted = 3 // one bit per boot, both set until we see a swing
  private readonly bones = new Array<Object3D | undefined>(BONE.ballR + 1)

  bind(body: MotionBody | null): void {
    this.planted = 3
    for (let i = BONE.thighL; i <= BONE.footR; i++) this.bones[i] = body?.root.getObjectByName(BONES[i])
  }

  hold(body: MotionBody): boolean {
    const { legs, pose, phase } = body.graph as Stride
    if (!legs) return false
    for (let i = 0; i < 2; i++) {
      if (!legs.stands(i as 0 | 1)) continue
      const leg = LEG_BONES[i]
      for (let b = leg.thigh; b <= leg.foot; b++) this.bones[b]?.quaternion.fromArray(pose.rot, b * 4)
    }
    // At high speed the phase wraps just before actual contact.
    return !this.planted && phase % 0.5 < 0.05
  }

  /** Update the graph and just the affected bones after the stride layers
   * have written them. A second full write would repeat arm easing. */
  apply(body: MotionBody, place: MotionPlace, weight: number, travel: number): void {
    const { phase, duty, legs, pose } = body.graph as Stride
    if (!legs || !(phase >= 0 && phase < 1 && duty > 0 && duty < 0.5)) return
    const { rest } = body
    const ground = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
    weight *= ramp(ground / rest.leg, 0.10, 0.02)
    if (weight <= 0) return

    // The airborne layer already sets the pelvis arc between contacts.
    const { pos, turn } = placeJoints(joints, pose, rest, BONE.ballR + 1)
    const r = pose.rot
    for (let i = 0; i < 2; i++) {
      const leg = LEG_BONES[i]
      const h = leg.thigh * 3, k = leg.calf * 3, a = leg.foot * 3
      const foot = legs.feet[i]
      if (legs.stands(i as 0 | 1)) {
        // On a long tick the boot can land too far under the hips to
        // reach toe-off without pulling the pelvis down. Reserve reach
        // on touchdown only, then hold that point for the whole stance.
        const sn = Math.sin(place.yaw), cs = Math.cos(place.yaw)
        if (!(this.planted & (1 << i))) {
          this.planted |= 1 << i
          const ahead = (foot.x - place.x) * sn + (foot.z - place.z) * cs
          // Allow two more ticks of support, up to 45% of a leg behind
          // the pelvis. Limit the landing reach even after a hitch.
          const target = Math.min(0.55 * rest.leg, 2 * travel - 0.45 * rest.leg)
          const lead = Math.max(0, target - ahead) * weight
          foot.x += sn * lead
          foot.z += cs * lead
        }
        foot.gx *= 1 - weight
        foot.gz *= 1 - weight

        // The soft reach limit can leave the ball a few mm short. Keep
        // the same leg length and boot pitch, taking up the difference
        // vertically while grounding keeps the sole on the surface.
        const x = foot.x - place.x, z = foot.z - place.z, b = leg.ball * 3
        const dx = (x * cs - z * sn - pos[b]) * weight
        const dz = (x * sn + z * cs - pos[b + 2]) * weight
        if (dx * dx + dz * dz < 1e-12) continue
        const sx = pos[a] - pos[h], sy = pos[a + 1] - pos[h + 1], sz = pos[a + 2] - pos[h + 2]
        ankle[0] = pos[a] + dx
        ankle[1] = pos[h + 1] - Math.sqrt(Math.max(0, sy * sy - dx * (2 * sx + dx) - dz * (2 * sz + dz)))
        ankle[2] = pos[a + 2] + dz
        solveLeg(pose, joints, rest, i as 0 | 1, ankle)
        for (let j = leg.thigh; j <= leg.foot; j++) this.bones[j]?.quaternion.fromArray(r, j * 4)
        continue
      }
      this.planted &= ~(1 << i)
      const thigh = Math.atan2(pos[k + 2] - pos[h + 2], pos[h + 1] - pos[k + 1])
      const shin = Math.atan2(pos[k + 2] - pos[a + 2], pos[k + 1] - pos[a + 1])
      const swing = weight * ramp(foot.since, 0, 0.045)
      const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
      // Meet the opposite push-off just above hip height. Release into
      // the original downswing so the shin unfolds on the clip's timing.
      const drive = ramp(u, 0.65, 0.79) * ramp(u, 0.96, 0.835)
      const hip = swing * drive * (thigh - 93 * rad)
      const knee = -swing * 10 * rad * ramp(shin, 80 * rad, 117 * rad)

      // Figure X expressed in each parent frame. Subtract the parent's
      // pitch so the boot retains the solver's original landing angle.
      for (let b = leg.thigh; b <= leg.foot; b++) {
        const delta = b === leg.thigh ? hip : b === leg.calf ? knee - hip : -knee
        if (!delta) continue
        const j = PARENT[b] * 4, l = b * 4
        const x = turn[j], y = turn[j + 1], z = turn[j + 2], q = turn[j + 3]
        const sn = Math.sin(delta * 0.5), c = Math.cos(delta * 0.5)
        const dx = sn * (1 - 2 * (y * y + z * z))
        const dy = sn * 2 * (x * y - z * q)
        const dz = sn * 2 * (x * z + y * q)
        const rx = r[l], ry = r[l + 1], rz = r[l + 2], rw = r[l + 3]
        r[l] = c * rx + dx * rw + dy * rz - dz * ry
        r[l + 1] = c * ry + dy * rw + dz * rx - dx * rz
        r[l + 2] = c * rz + dz * rw + dx * ry - dy * rx
        r[l + 3] = c * rw - dx * rx - dy * ry - dz * rz
        this.bones[b]?.quaternion.fromArray(r, l)
      }
    }
  }
}
