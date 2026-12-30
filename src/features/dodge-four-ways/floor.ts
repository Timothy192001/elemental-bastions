// A rolling body lies on the ground and not in it (pure, in place). The rolls themselves do; but the first sixth of a second
// is still flowing out of the stance before, and half a somersault with half a stance has its head under the floor.
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'

const J = makeJoints()
/** What a body rolls over, and how thick it is there (m from the joint): `captain.ts` `touching`, a little less for what gives. */
const PARTS = [BONE.head, BONE.spine3, BONE.pelvis, BONE.armL, BONE.armR, BONE.handL, BONE.handR] as const
const THICK = [0.13, 0.15, 0.14, 0.09, 0.09, 0.04, 0.04] as const

/** Raises the body until nothing it rolls over is in the ground. Returns by how much (m). */
export function layOnGround(p: Pose, rest: RigRest): number {
  placeJoints(J, p, rest, FINGER_START)
  let need = 0
  for (let i = 0; i < PARTS.length; i++) {
    const deep = THICK[i] - J.pos[PARTS[i] * 3 + 1]
    if (deep > need) need = deep
  }
  if (need > 0) p.hips[1] += need / rest.leg
  return need
}
