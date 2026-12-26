import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { type FootPath, LEG_BONES } from '../../game/motion-legs.ts'
import { mix, smooth } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, PARENT } from '../../game/motion-rig.ts'
import type { MotionInput } from '../../game/motion-types.ts'

const joints = makeJoints()
const rad = Math.PI / 180

/** Phase relative to each landing, from the clip the graph has already retimed.
 * The sole solver owns all of stance. Shape only the airborne recovery, where
 * the solver's reach correction can leave the heel trailing along the floor. */
export function runningStride(body: MotionBody, input: MotionInput, path: FootPath): void {
  if (input.vz <= 2.4 || !input.grounded || input.guard || input.crouch || input.move) return
  const { graph, rest } = body
  const { pose, shown } = graph
  const locks = (graph as FullGraph).legs
  if (!locks || path.lands[0] < 0 || path.lands[1] < 0) return
  const speed = Math.sqrt(input.vx * input.vx + input.vz * input.vz)
  const run = smooth((speed - 2.4) / 1.4) * smooth((input.vz / speed - 0.72) / 0.25)
  if (run <= 0) return
  const sprint = smooth((speed - 3.9) / 0.9)
  const start = mix(0.43, 0.28, sprint)
  const swing = mix(0.43, 0.37, sprint)
  const lift = mix(0.43, 0.34, sprint)
  const high = mix(0.84, 0.74, sprint)
  const folded = mix(0.65, 0.52, sprint)
  const peak = mix(input.calm ? 48 : 54, 79, sprint)
  const tuck = mix(input.calm ? 84 : 92, 104, sprint)
  const P = placeJoints(joints, pose, rest, BONE.ballR + 1).pos
  const phase = shown.t / path.seconds
  for (let i = 0; i < 2; i++) {
    if (locks.stands(i as 0 | 1)) continue
    const since = phase - path.lands[i]
    const u = since - Math.floor(since)
    // Ease back to the solver on steps and slopes, and whenever release is late.
    const sole = locks.feet[i]
    const terrain = smooth(1 - Math.abs(sole.gy) / (0.08 * rest.leg))
    const release = Math.min(smooth((u - start) / 0.10), smooth(sole.since / 0.032))
    const w = run * terrain * release * smooth((0.94 - u) / 0.15)
    if (w <= 0) continue
    const leg = LEG_BONES[i]
    const t = leg.thigh * 3, k = leg.calf * 3, a = leg.foot * 3, b = leg.ball * 3
    const thigh = Math.atan2(P[k + 2] - P[t + 2], P[t + 1] - P[k + 1])
    const shin = Math.atan2(P[k + 2] - P[a + 2], P[k + 1] - P[a + 1])
    const foot = Math.atan2(P[a + 1] - P[b + 1], P[b + 2] - P[a + 2])

    // Extend through toe-off. Fold the shin as the thigh comes through,
    // then open the knee and bring the toes up before the next contact.
    const knee = smooth((u - swing) / (high - swing))
    const strike = smooth((u - high) / (0.98 - high))
    const fold = smooth((u - lift) / (folded - lift))
    const open = smooth((u - folded) / (mix(0.965, 0.91, sprint) - folded))
    const drive = mix(-30, peak, knee) - (peak - 32) * strike
    const trail = mix(45, tuck, fold) * (1 - open)
    const toe = mix(98, 122, fold) - 96 * open

    // Figure-space pitches. Subtract each parent's rotation once, leaving
    // the clip's lateral placement, hip counter-rotation and axial twist.
    const hipTurn = (-drive * rad + thigh) * w
    const kneeTurn = (trail * rad - shin) * w
    const ankleTurn = (toe * rad - foot) * w
    // Rotate about figure X in each parent's local space. X is invariant
    // under the preceding pitch corrections, so all three use the same
    // joint pass. Passing angles to turnBone here boxes them on Node 22.
    const r = pose.rot, world = joints.turn
    for (let bone = leg.thigh; bone <= leg.foot; bone++) {
      const angle = bone === leg.thigh ? hipTurn : bone === leg.calf ? kneeTurn - hipTurn : ankleTurn - kneeTurn
      const j = PARENT[bone] * 4, l = bone * 4
      const x = world[j], y = world[j + 1], z = world[j + 2], q = world[j + 3]
      const sn = Math.sin(angle * 0.5), c = Math.cos(angle * 0.5)
      const dx = sn * (1 - 2 * (y * y + z * z))
      const dy = sn * 2 * (x * y - z * q)
      const dz = sn * 2 * (x * z + y * q)
      const rx = r[l], ry = r[l + 1], rz = r[l + 2], rw = r[l + 3]
      r[l] = c * rx + dx * rw + dy * rz - dz * ry
      r[l + 1] = c * ry + dy * rw + dz * rx - dx * rz
      r[l + 2] = c * rz + dz * rw + dx * ry - dy * rx
      r[l + 3] = c * rw - dx * rx - dy * ry - dz * rz
    }
  }
}
