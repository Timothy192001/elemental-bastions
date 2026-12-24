// How somebody at home stands (pure): square and tall on nearly straight legs, one foot a little ahead, the arms hanging.
// The library makes it as the clip `CALM_CLIP` for whoever has `MotionInput.calm`; the breath and the weight going from
// leg to leg are the graph's. Tested in calm-stance.test.ts.
import { align, blankClip, editClip, framePose, putPose, type PoseClip } from './motion-clip.ts'
import { quatBetween, quatCopy, quatInvMul, quatMul } from './motion-math.ts'
import { makeJoints, makePose, placeJoints, restPose, turnBone, type Pose } from './motion-pose.ts'
import { BONE, BONE_COUNT, FINGER_START, PARENT, type RigRest } from './motion-rig.ts'

export const CALM_CLIP = 'Idle_Calm'

const DEG = Math.PI / 180
/** degrees: the upper arm out from the side and behind hanging, the forearm in toward the body and ahead; the arms' slow
 *  swing; each leg's thigh ahead and knee bent */
const ARM = { out: 10, back: 4, into: 1, ahead: 14, sway: 1.2 }
const STAND = [[6, 7], [1, 5]] as const
const FRAMES = 121
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL, 1], [BONE.armR, BONE.foreR, BONE.handR, -1]] as const
const LEGS = [[BONE.thighL, BONE.calfL, BONE.footL], [BONE.thighR, BONE.calfR, BONE.footR]] as const

const joints = makeJoints()
const Q = new Float32Array(8)

/** Turns a bone so that the way to `end` goes `side` degrees to its own side (`s`) and `fore` degrees ahead of hanging. */
function hang(p: Pose, rest: RigRest, bone: number, end: number, s: number, side: number, fore: number): void {
  const { pos, turn } = placeJoints(joints, p, rest)
  const [x, y, z] = [0, 1, 2].map((k) => pos[end * 3 + k] - pos[bone * 3 + k])
  const c = Math.cos(side * DEG)
  quatBetween(Q, 0, x, y, z, s * Math.sin(side * DEG), -c * Math.cos(fore * DEG), c * Math.sin(fore * DEG))
  quatMul(Q, 4, Q, 0, turn, bone * 4)
  quatInvMul(p.rot, bone * 4, turn, PARENT[bone] * 4, Q, 4)
}

/** The stance, with relaxed shoulders and the walking clip’s fingers. */
export function calmClip(walk: PoseClip, rest: RigRest): PoseClip {
  const p = restPose(makePose(), rest)
  const w = framePose(makePose(), walk, 0)
  for (let b = FINGER_START; b < BONE_COUNT; b++) quatCopy(p.rot, b * 4, w.rot, b * 4)
  ARMS.forEach(([arm, fore, hand, s]) => {
    turnBone(p, PARENT[arm], 0, 0, 1, -s * 3 * DEG)
    hang(p, rest, arm, fore, s, ARM.out, -ARM.back)
    hang(p, rest, fore, hand, s, -ARM.into, ARM.ahead)
  })
  LEGS.forEach(([thigh, calf, foot], i) => {
    const [ahead, bent] = STAND[i]
    const spread = (i ? -1 : 1) * 2.6 * DEG
    turnBone(p, thigh, 0, 0, 1, spread)
    turnBone(p, foot, 0, 0, 1, -spread)
    turnBone(p, thigh, 1, 0, 0, -ahead * DEG)
    turnBone(p, calf, 1, 0, 0, bent * DEG)
    turnBone(p, foot, 1, 0, 0, (ahead - bent) * DEG)
  })
  const o = blankClip(CALM_CLIP, FRAMES, true)
  for (let i = 0; i < FRAMES; i++) putPose(o, i, p)
  o.fingers = walk.fingers
  return editClip(align(o), (q, u) => {
    const a = Math.sin(u * 2 * Math.PI) * ARM.sway * DEG
    turnBone(q, BONE.armL, 1, 0, 0, a)
    turnBone(q, BONE.armR, 1, 0, 0, -a * 0.8)
  })
}
