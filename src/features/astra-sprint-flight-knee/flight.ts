import type { Object3D } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, PARENT } from '../../game/motion-rig.ts'

type Stride = FullGraph & { readonly phase: number; readonly duty: number }
const joints = makeJoints()
const rad = Math.PI / 180

export class Flight {
  private readonly bones = new Array<Object3D | undefined>(BONE.ballR + 1)

  bind(body: MotionBody | null): void {
    for (let i = BONE.thighL; i <= BONE.footR; i++) this.bones[i] = body?.root.getObjectByName(BONES[i])
    this.bones[BONE.pelvis] = body?.root.getObjectByName(BONES[BONE.pelvis])
  }

  /** Update the graph and just the affected bones after the stride layers
   * have written them. A second full write would repeat arm easing. */
  apply(body: MotionBody, weight: number): void {
    const { phase, duty, legs, pose } = body.graph as Stride
    if (!legs || !(phase >= 0 && phase < 1 && duty > 0 && duty < 0.5)) return
    const { rest } = body
    const ground = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
    weight *= ramp(ground / rest.leg, 0.10, 0.02)
    if (weight <= 0) return

    // The fastest strides land just after the phase wraps. Follow that
    // contact window, easing the pelvis through a lower apex in leg units.
    const fast = ramp(duty, 0.27, 0.2)
    const late = 0.035 * fast
    const step = phase < 0.5 ? phase : phase - 0.5
    const t = ((step < late ? step + 0.5 : step) - duty) / (0.5 + late - duty)
    if (t > 0 && !legs.stands(0) && !legs.stands(1)) {
      const arc = 4 * t * (1 - t)
      const target = -0.074 - late + (0.042 + 0.6 * late) * arc
      const change = (target - pose.hips[1]) * weight * ramp(arc, 0, 0.25)
      // The armature is Z-up and may use different units. Its written
      // height gives the scale without a matrix update.
      const pelvis = this.bones[BONE.pelvis]
      const height = rest.offset[BONE.pelvis * 3 + 2] + pose.hips[1] * rest.leg
      if (pelvis && height > 0) pelvis.position.z *= 1 + change * rest.leg / height
      pose.hips[1] += change
    }

    const { pos, turn } = placeJoints(joints, pose, rest, BONE.ballR + 1)
    const r = pose.rot
    for (let i = 0; i < 2; i++) {
      if (legs.stands(i as 0 | 1)) continue
      const leg = LEG_BONES[i]
      const h = leg.thigh * 3, k = leg.calf * 3, a = leg.foot * 3
      const thigh = Math.atan2(pos[k + 2] - pos[h + 2], pos[h + 1] - pos[k + 1])
      const shin = Math.atan2(pos[k + 2] - pos[a + 2], pos[k + 1] - pos[a + 1])
      const swing = weight * ramp(legs.feet[i].since, 0, 0.045)
      // Round off the top of the drive, keeping the shin free to unfold.
      const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
      const reach = ramp(u, 0.75, 0.96)
      const limit = (62 - 23 * reach) * rad
      const hip = swing * ramp(u, 0.56, 0.675) * ramp(u, 0.99, 0.935) * Math.max(0, thigh - limit)
      // Open the shin as the thigh drops to preserve reach. Faster strides
      // already open farther, so they need less help.
      const open = ramp(u, 0.75, 0.89) * ramp(u, 0.95, 0.89)
      const knee = -swing * rad * (10 * ramp(shin, 80 * rad, 117 * rad) + (14 - 7 * fast) * open)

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
