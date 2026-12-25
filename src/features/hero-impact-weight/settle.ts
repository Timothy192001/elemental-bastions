// The give of the knees on a finished pose (pure). The boots stay where the motion library planted them.
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, type RigRest } from '../../game/motion-rig.ts'
import { WEIGHT } from './rules.ts'

const J = makeJoints()
const FEET = [new Float32Array(3), new Float32Array(3)] as const
const SOLES = [new Float32Array(4), new Float32Array(4)] as const
const ANKLES = [BONE.footL, BONE.footR] as const

/** Lowers the hips by `down` metres (a little under 0: raises them). `share` 0..1 fades it all. */
export function laySettle(p: Pose, rest: RigRest, down: number, share = 1): void {
  const by = down * share
  if (Math.abs(by) < 1e-5) return
  placeJoints(J, p, rest, BONE.ballR + 1)
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 3; k++) FEET[i][k] = J.pos[ANKLES[i] * 3 + k]
    for (let k = 0; k < 4; k++) SOLES[i][k] = J.turn[ANKLES[i] * 4 + k]
  }
  const nod = (by / WEIGHT.settle.most) * WEIGHT.settle.nod
  turnBone(p, BONE.spine1, 1, 0, 0, nod * 0.4)
  turnBone(p, BONE.spine2, 1, 0, 0, nod * 0.6)
  turnBone(p, BONE.neck, 1, 0, 0, -nod * 0.5)
  turnBone(p, BONE.head, 1, 0, 0, -nod * 0.5)
  p.hips[1] -= by / rest.leg
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, FEET[0], null, SOLES[0])
  solveLeg(p, J, rest, 1, FEET[1], null, SOLES[1])
}
