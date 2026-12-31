// Boots that a clip holds in the air or on their edge, put down flat on the clip's own floor. Pure; no allocation in a tick.
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { quatBetween, quatMix, quatMul, quatTurn } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { FINGER_START, type RigRest } from '../../game/motion-rig.ts'

const joints = makeJoints()
const TO = new Float32Array(3)
const UP = new Float32Array(3)
/** the foot laid flat, and how it is turned for that */
const FLAT = new Float32Array(8)

/** The way up in standing, in the space of the left and the right foot bone. */
const UPS = new WeakMap<RigRest, Float32Array>()
function upOf(rest: RigRest): Float32Array {
  let up = UPS.get(rest)
  if (up) return up
  up = new Float32Array(6)
  const p = makePose()
  p.rot.set(rest.turn)
  const { turn } = placeJoints(makeJoints(), p, rest, FINGER_START)
  for (let i = 0; i < 2; i++) {
    const t = LEG_BONES[i].foot * 4
    quatTurn(up, i * 3, [-turn[t], -turn[t + 1], -turn[t + 2], turn[t + 3]], 0, 0, 1, 0)
  }
  UPS.set(rest, up)
  return up
}

/** Both boots by `k` (0..1) of the way from where a pose has them down onto their soles; they point where they did, the knees
 *  give for it, and the hips stay where they are. */
export function setDown(pose: Pose, rest: RigRest, k: number): void {
  const up = upOf(rest)
  placeJoints(joints, pose, rest, FINGER_START)
  for (let i = 0; i < 2; i++) {
    const { foot, ball } = LEG_BONES[i]
    const a = foot * 3
    const t = foot * 4
    quatTurn(UP, 0, joints.turn, t, up[i * 3], up[i * 3 + 1], up[i * 3 + 2])
    quatBetween(FLAT, 4, UP[0], UP[1], UP[2], 0, 1, 0)
    quatMul(FLAT, 0, FLAT, 4, joints.turn, t)
    quatMix(FLAT, 0, joints.turn, t, FLAT, 0, k)
    TO[0] = joints.pos[a]
    TO[1] = joints.pos[a + 1] + (rest.ankle - joints.pos[a + 1]) * k
    TO[2] = joints.pos[a + 2]
    solveLeg(pose, joints, rest, i as 0 | 1, TO, null, FLAT)
    // (the toes lie along the ground with the rest of the boot)
    quatMix(pose.rot, ball * 4, pose.rot, ball * 4, rest.turn, ball * 4, k)
  }
}
