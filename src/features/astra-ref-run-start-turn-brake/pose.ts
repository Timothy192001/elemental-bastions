import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES, solveLeg, type Legs } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, turnBone } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import type { Effort } from './effort.ts'

const joints = makeJoints()
const ankle = new Float32Array(3)

/** Give the swinging boot room to catch the body's weight. Pick once,
 * before it comes down, and never offset a held contact or a recovery. */
export function reach(body: MotionBody, effort: Effort, legs: Legs): void {
  const { rest, graph } = body
  const { balls } = legs
  if (Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy)) > rest.leg * 0.04) return
  if (effort.lead < 0) {
    if (effort.brake > 0.6) return
    const side = balls[1] > balls[4] ? 0 : 1
    if (legs.stands(side) || balls[side * 3 + 1] < rest.ball + 0.07) return
    effort.lead = side
  }
  const side = effort.lead as 0 | 1
  const p = placeJoints(joints, graph.pose, rest, BONE.ballR + 1).pos
  const a = LEG_BONES[side].foot * 3
  ankle[0] = p[a]
  ankle[1] = p[a + 1]
  ankle[2] = p[a + 2] + 0.235 * rest.leg * ramp(effort.brake, 0, 0.68)
  solveLeg(graph.pose, joints, rest, side, ankle)
}

/** Return the lead contact for one scuff, or -1 while the boot is coming down. */
export function transfer(body: MotionBody, effort: Effort, home: boolean): number {
  const { pose, legs } = body.graph as FullGraph
  const { rest } = body
  if (!legs) return -1
  const terrain = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
  const weight = ramp(terrain / rest.leg, 0.1, 0.025)
  if (!weight) return -1
  const push = weight * effort.launch
  const bank = weight * effort.bank
  const stop = weight * effort.brake
  const dx = 0.065 * bank
  const dz = 0.078 * push - (home ? 0.16 : 0.09) * stop
  const drop = (home ? 0.092 : 0.052) * push + 0.032 * Math.abs(bank) +
    stop * (home ? 0.145 : 0.085) * ramp(pose.hips[1], -0.36, -0.12)

  // Recover each original ankle by subtracting the hip translation,
  // then solve back to it with the original sole orientation.
  // High swing legs ride with the pelvis. Never edit the graph's locks.
  const h = pose.hips
  h[0] += dx
  h[1] -= drop
  h[2] += dz
  const pos = placeJoints(joints, pose, rest, BONE.ballR + 1).pos
  let contact = -1
  let ahead = 0.12 * rest.leg
  for (let i = 0; i < 2; i++) {
    const side = i as 0 | 1
    const leg = LEG_BONES[i]
    const a = leg.foot * 3
    const b = leg.ball * 3
    const held = legs.stands(side)
    const height = pos[b + 1] + drop * rest.leg - rest.ball
    const keep = held ? 1 : ramp(height, 0.19, 0.04)
    if (!keep) continue
    const scale = rest.leg * keep
    ankle[0] = pos[a] - dx * scale
    ankle[1] = pos[a + 1] + drop * scale
    ankle[2] = pos[a + 2] - dz * scale
    solveLeg(pose, joints, rest, side, ankle)
    const reach = pos[b + 2] - pos[BONE.pelvis * 3 + 2]
    if (held && stop > 0.35 && height < 0.055 && reach > ahead) {
      ahead = reach
      contact = side
    }
  }

  // The forward shift lengthens the rear push. Put the shoulders over
  // the hips on the catch and open the arms to balance the backward sit.
  const pitch = (home ? 0.28 : 0.16) * push - (home ? 0.1 : 0.045) * stop
  const roll = -0.115 * bank
  const angle = Math.sqrt(pitch * pitch + roll * roll)
  if (angle > 0.0001) {
    const x = pitch / angle, z = roll / angle
    turnBone(pose, BONE.spine1, x, 0, z, angle * 0.65)
    turnBone(pose, BONE.spine2, x, 0, z, angle * 0.35)
    turnBone(pose, BONE.neck, x, 0, z, -angle * 0.76)
  }
  if (stop) {
    turnBone(pose, BONE.armL, 0, 0, 1, 0.31 * stop)
    turnBone(pose, BONE.armR, 0, 0, 1, -0.31 * stop)
    turnBone(pose, BONE.armL, 1, 0, 0, -0.22 * stop)
    turnBone(pose, BONE.armR, 1, 0, 0, -0.22 * stop)
  }
  return contact
}
