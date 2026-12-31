// The landing laid into a stance (pure): the boots stay where the stance has them, the hips sink between them.
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, type RigRest } from '../../game/motion-rig.ts'
import { LAND } from './rules.ts'

const J = makeJoints()
const FEET = [new Float32Array(3), new Float32Array(3)] as const
const SOLES = [new Float32Array(4), new Float32Array(4)] as const
const ANKLES = [BONE.footL, BONE.footR] as const

/** Puts a body that stands in `p` into its landing: `deep` 0..1 for the hips and the chest, `arms` 0..1 for the guard. */
export function layLanding(p: Pose, rest: RigRest, deep: number, arms: number): void {
  placeJoints(J, p, rest, BONE.ballR + 1)
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 3; k++) FEET[i][k] = J.pos[ANKLES[i] * 3 + k]
    for (let k = 0; k < 4; k++) SOLES[i][k] = J.turn[ANKLES[i] * 4 + k]
  }
  const nod = LAND.chest * deep
  turnBone(p, BONE.spine1, 1, 0, 0, nod * 0.45)
  turnBone(p, BONE.spine2, 1, 0, 0, nod * 0.35)
  turnBone(p, BONE.spine3, 1, 0, 0, nod * 0.2)
  turnBone(p, BONE.neck, 1, 0, 0, -nod * LAND.head * 0.45)
  turnBone(p, BONE.head, 1, 0, 0, -nod * LAND.head * 0.55)
  // (a raised arm is pitched ahead: turned on about the same line it goes down)
  turnBone(p, BONE.armL, 1, 0, 0, LAND.arms * arms - nod * 0.5)
  turnBone(p, BONE.armR, 1, 0, 0, LAND.arms * arms - nod * 0.5)
  p.hips[1] -= (LAND.down * deep) / rest.leg
  p.hips[2] += (LAND.ahead * deep) / rest.leg
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, FEET[0], null, SOLES[0])
  solveLeg(p, J, rest, 1, FEET[1], null, SOLES[1])
}
