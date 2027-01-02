import type { Quaternion } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import { LEG_BONES, REACH, solveLeg } from '../../game/motion-legs.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { clamp, ramp } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints, turnBone } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START } from '../../game/motion-rig.ts'
import { Balance } from './balance.ts'

const hip = BONE.pelvis * 3
const neck = BONE.neck * 3

/** Work on the actual local rotations after stance, arm easing and the
 * flight pass. Keep the graph's history and its foot targets untouched. */
export class Carriage {
  readonly balance = new Balance()
  private readonly bones = new Array<Quaternion | undefined>(FINGER_START)
  private readonly pose = makePose()
  private readonly joints = makeJoints()
  private readonly ankle = new Float32Array(3)
  private markX = 0
  private markZ = 0
  private support = 0
  private caught = 0

  bind(body: MotionBody | null): void {
    this.reset()
    for (let i = BONE.pelvis; i < FINGER_START; i++)
      this.bones[i] = body?.root.getObjectByName(BONES[i])?.quaternion
  }

  reset(): void {
    this.balance.reset()
    this.support = this.caught = 0
  }

  apply(drive: MotionDrive, dt: number, low: boolean): void {
    const { body, place } = drive
    const b = this.balance
    if (!b.brake) this.support = this.caught = 0
    if (!b.bank && !b.transition && !b.brake) return
    const graph = body.graph as FullGraph
    const legs = graph.legs
    if (!legs) return
    const terrain = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy)) / body.rest.leg
    const weight = ramp(terrain, 0.12, 0.035)
    if (!weight) return

    const pose = this.pose
    const end = b.brake ? BONE.ballR + 1 : BONE.head + 1
    for (let i = BONE.pelvis; i < end; i++) {
      const q = this.bones[i]
      if (!q) return
      q.toArray(pose.rot, i * 4)
    }
    pose.hips.set(graph.pose.hips)
    const p = placeJoints(this.joints, pose, body.rest, end).pos
    const up = p[neck + 1] - p[hip + 1]
    const roll = Math.atan2(p[neck] - p[hip], up)
    const pitch = Math.atan2(p[neck + 2] - p[hip + 2], up)
    const turn = ramp(Math.abs(b.bank), 0, 0.125)
    // Correct the difference from the visible lean. On a sharp cut the
    // existing inertia can already be past the target.
    let across = (b.bank - roll) * turn
    let along = (b.pitch - pitch) * b.transition
    if (b.brake) {
      // The lead foot may still be in flight on release. Read which boot
      // actually takes the weight and stay on that side through double support.
      if (!this.support && b.stop < 0.3 && place.vx * place.vx + place.vz * place.vz < 12.25) {
        const left = BONE.ballL * 3, right = BONE.ballR * 3
        const lead = p[left + 2] > p[right + 2] ? left : right
        const height = p[lead + 1] - body.rest.ball
        if (height < 0.065 && p[lead + 2] - p[hip + 2] > 0.06) {
          this.support = lead === left ? 1 : -1
          const cs = Math.cos(place.yaw), sn = Math.sin(place.yaw)
          this.markX = place.x + cs * p[lead] + sn * p[lead + 2]
          this.markZ = place.z - sn * p[lead] + cs * p[lead + 2]
        }
      }
      if (this.support) {
        this.caught += dt
        if (terrain < 0.035 && b.stop < 0.46) this.hold(drive)
      }
      const load = ramp(this.caught, 0, 0.115) * ramp(this.caught, 0.41, 0.19)
      // Let the shoulders travel over the catching leg a fraction after
      // the hips sit back. Unwind as the rear foot comes through.
      across += (this.support * 0.085 * load - roll) * b.brake * (1 - turn)
      along = (0.105 + 0.17 * load - pitch) * b.brake
    }

    // Positive X pitches forward, negative Z rolls left. Divide the
    // correction along the spine and take most of it back at the neck.
    across = weight * clamp(across * 1.22, -0.32, 0.32)
    along = weight * clamp(along * 1.22, -0.36, 0.36)
    const angle = Math.sqrt(across * across + along * along)
    if (angle > 0.0001) {
      const x = along / angle, z = -across / angle
      turnBone(pose, BONE.spine1, x, 0, z, 0.68 * angle)
      turnBone(pose, BONE.spine2, x, 0, z, 0.32 * angle)
      turnBone(pose, BONE.neck, x, 0, z, -0.85 * angle)
      this.write(BONE.spine1)
      this.write(BONE.spine2)
      this.write(BONE.neck)
    }
    // The outside elbow opens for balance. Leave the hand and forearm
    // stroke alone, and skip this secondary motion on low quality.
    if (!low && turn) {
      const arm = b.bank > 0 ? BONE.armR : BONE.armL
      const clav = arm - 1
      this.bones[clav]?.toArray(pose.rot, clav * 4)
      this.bones[arm]?.toArray(pose.rot, arm * 4)
      turnBone(pose, arm, 0, 0, 1, -0.48 * b.bank * turn * weight)
      this.write(arm)
    }
  }

  // Most contacts are already exact. Only take up residual slip during
  // compression, holding the ball through heel roll. The recovery lifts
  // away from the mark before the foot returns under the pelvis.
  private hold(drive: MotionDrive): void {
    const { body, place } = drive
    const p = this.joints.pos
    const side = this.support > 0 ? 0 : 1
    const leg = LEG_BONES[side]
    const a = leg.foot * 3, b = leg.ball * 3, h = leg.thigh * 3
    const x = this.markX - place.x, z = this.markZ - place.z
    const cs = Math.cos(place.yaw), sn = Math.sin(place.yaw)
    const dx = cs * x - sn * z - p[b], dz = sn * x + cs * z - p[b + 2]
    const drift = dx * dx + dz * dz
    if (drift < 0.00000025) return
    const release = ramp(this.balance.stop, 0.32, 0.46)
    const keep = (1 - release) * ramp((p[b + 1] - body.rest.ball) / body.rest.leg, 0.16, 0.08)
    if (!keep || drift > 0.09) return
    const target = this.ankle
    target[0] = p[a] + dx * keep
    target[2] = p[a + 2] + dz * keep
    const lift = Math.min(0.055, Math.sqrt(drift) * 0.5) * 4 * keep * release
    target[1] = p[a + 1] + lift
    const tx = target[0] - p[h], ty = target[1] - p[h + 1], tz = target[2] - p[h + 2]
    const reach = REACH.full * body.rest.leg
    if (tx * tx + ty * ty + tz * tz > reach * reach) return
    solveLeg(this.pose, this.joints, body.rest, side, target)
    for (let i = leg.thigh; i <= leg.foot; i++) this.write(i)
  }

  private write(i: number): void {
    this.bones[i]?.fromArray(this.pose.rot, i * 4)
  }
}
