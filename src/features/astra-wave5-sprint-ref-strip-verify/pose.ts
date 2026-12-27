import type { Quaternion } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START, PARENT } from '../../game/motion-rig.ts'

const joints = makeJoints()
const ankle = new Float32Array(3)
const rad = Math.PI / 180

const links = [BONE.spine1, BONE.neck, BONE.armL, BONE.foreL, BONE.armR, BONE.foreR] as const

/** Bind once per player. Later layers may read the graph again or leave
 * the already eased bones alone. Update both without a second full write. */
export class Carriage {
  private readonly bones = new Array<Quaternion | undefined>(links.length)

  bind(body: MotionBody | null): void {
    for (let i = 0; i < links.length; i++) this.bones[i] = body?.root.getObjectByName(BONES[links[i]])?.quaternion
  }

  /** The rear elbow can rise above the shoulder. Lower it on the
   * backswing, letting the forearm trail so the hand still clears the hip.
   * Let the chest come up a little as the knees pass, eyes still level. */
  apply(body: MotionBody, weight: number, calm: boolean): void {
    const { pose } = body.graph
    const { pos, turn } = placeJoints(joints, pose, body.rest, FINGER_START)
    const split = Math.abs(pos[BONE.calfL * 3 + 2] - pos[BONE.calfR * 3 + 2]) / body.rest.leg
    const rise = weight * 4 * rad * ramp(split, 0.72, 0.08)
    const r = pose.rot
    // All adjustments rotate about figure X. The original parent
    // transforms work for the entire chain, including the neck counterturn.
    let trail = 0
    for (let i = 0; i < links.length; i++) {
      const b = links[i]
      let angle = i === 0 ? -rise : rise
      if (b === BONE.armL || b === BONE.armR) {
        const a = b * 3
        const back = Math.atan2(pos[a + 2] - pos[a + 5], pos[a + 1] - pos[a + 4])
        const pull = weight * ramp(back, 59 * rad, 101 * rad)
        angle = -pull * 14.5 * rad
        const fore = Math.atan2(pos[a + 8] - pos[a + 5], pos[a + 4] - pos[a + 7])
        // Combat posture already opens the elbow on the return.
        trail = calm ? pull * Math.min(11.5 * rad, Math.max(0, back + fore - 77 * rad)) : 0
      } else if (b === BONE.foreL || b === BONE.foreR) angle = trail
      if (angle === 0) continue
      const j = PARENT[b] * 4, k = b * 4
      const x = turn[j], y = turn[j + 1], z = turn[j + 2], w = turn[j + 3]
      const s = Math.sin(angle * 0.5), c = Math.cos(angle * 0.5)
      const dx = s * (1 - 2 * (y * y + z * z))
      const dy = 2 * s * (x * y - w * z)
      const dz = 2 * s * (x * z + w * y)
      const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
      r[k] = c * rx + dx * rw + dy * rz - dz * ry
      r[k + 1] = c * ry + dy * rw + dz * rx - dx * rz
      r[k + 2] = c * rz + dz * rw + dx * ry - dy * rx
      r[k + 3] = c * rw - dx * rx - dy * ry - dz * rz
      const q = this.bones[i]
      if (q) q.set(
        c * q.x + dx * q.w + dy * q.z - dz * q.y,
        c * q.y + dy * q.w + dz * q.x - dx * q.z,
        c * q.z + dz * q.w + dx * q.y - dy * q.x,
        c * q.w - dx * q.x - dy * q.y - dz * q.z,
      )
    }
  }
}

/** Ease only the deepest compression of the stop. Keep both ankle
 * targets and sole angles, reserving reach for the longer leg. */
export function brake(body: MotionBody): boolean {
  const { pose } = body.graph
  const { rest } = body
  const depth = -pose.hips[1] - 0.27
  if (depth <= 0) return false
  const p = placeJoints(joints, pose, rest, BONE.ballR + 1).pos
  let lift = 0.65 * depth * rest.leg
  for (let i = 0; i < 2; i++) {
    const h = LEG_BONES[i].thigh * 3, a = LEG_BONES[i].foot * 3
    const x = p[a] - p[h], y = p[a + 1] - p[h + 1], z = p[a + 2] - p[h + 2]
    lift = Math.min(lift, rest.leg * 0.95 - Math.sqrt(x * x + y * y + z * z))
  }
  if (lift <= 0) return false
  pose.hips[1] += lift / rest.leg
  for (let i = 0; i < 2; i++) {
    const a = LEG_BONES[i].foot * 3
    for (let k = 0; k < 3; k++) ankle[k] = p[a + k]
    // Translate this chain before solving it back to its original target.
    for (let b = LEG_BONES[i].thigh; b <= LEG_BONES[i].foot; b++) p[b * 3 + 1] += lift
    solveLeg(pose, joints, rest, i as 0 | 1, ankle)
  }
  return true
}
