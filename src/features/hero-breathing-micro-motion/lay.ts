// The micro-motion on a finished pose of the motion library (pure). Boots stay where they stand, the trunk as upright as it
// was, and no arm comes nearer to the body than the library had it.
import { quatCopy, quatMulInv, quatTurn } from '../../game/motion-math.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, makePose, placeJoints, restPose, turnBone, type Joints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import type { MicroMotion } from './motion.ts'

const ARMS = [
  [BONE.clavL, BONE.armL, BONE.foreL, BONE.handL, 1],
  [BONE.clavR, BONE.armR, BONE.foreR, BONE.handR, -1],
] as const
const FEET = [BONE.footL, BONE.footR] as const

const was = makeJoints()
const now = makeJoints()
const V = new Float32Array(3)
const Q = new Float32Array(4)
const foot = new Float32Array(3)
const sole = new Float32Array(4)
const RESTS = new WeakMap<RigRest, Joints>()

/** The way a bone faces, over the ground (radians, + = to the figure's left): its turn against its turn at rest. */
function facing(j: Joints, rest: RigRest, bone: number): number {
  let r = RESTS.get(rest)
  if (!r) RESTS.set(rest, (r = placeJoints(makeJoints(), restPose(makePose(), rest), rest, FINGER_START)))
  quatMulInv(Q, 0, j.turn, bone * 4, r.turn, bone * 4)
  quatTurn(V, 0, Q, 0, 0, 0, 1)
  return Math.atan2(V[0], V[2])
}

/** Where head and chest face in a pose. */
export function lookOf(p: Pose, rest: RigRest, out: { head: number; chest: number }): void {
  placeJoints(was, p, rest, FINGER_START)
  out.head = facing(was, rest, BONE.head)
  out.chest = facing(was, rest, BONE.spine3)
}

/** How far a joint of an arm is out from the middle of the body, to its own side (m). */
const beside = (j: Joints, bone: number, of: number, side: number): number => (j.pos[bone * 3] - j.pos[of * 3]) * side

/** Lays it on, in place. `head`: the head's own turn (gaze.ts). */
export function layMicro(p: Pose, rest: RigRest, m: MicroMotion, head: number): void {
  placeJoints(was, p, rest, FINGER_START)

  // the weight over one leg: hips across, and the shoulder on that side sinks a little under a level head
  if (m.hips !== 0) {
    p.hips[0] += m.hips / rest.leg
    p.hips[1] -= m.drop / rest.leg
    turnBone(p, BONE.spine2, 0, 0, 1, -m.tip)
    turnBone(p, BONE.neck, 0, 0, 1, m.tip)
  }

  // the breath: the ribs open and the head stays level; the shoulders rise, and the arms go on hanging from them
  turnBone(p, BONE.spine2, 1, 0, 0, -m.ribs)
  turnBone(p, BONE.neck, 1, 0, 0, m.ribs)

  // the shoulders come late, the eyes do not
  turnBone(p, BONE.spine3, 0, 1, 0, m.late)
  turnBone(p, BONE.neck, 0, 1, 0, -m.late + head * 0.4)
  turnBone(p, BONE.head, 0, 1, 0, head * 0.6)
  for (const [clav, arm, , , side] of ARMS) {
    turnBone(p, clav, 0, 0, 1, m.lift * side)
    turnBone(p, arm, 0, 0, 1, (m.room - m.lift) * side)
    turnBone(p, arm, 1, 0, 0, -m.arms)
  }

  placeJoints(now, p, rest, FINGER_START)
  for (const [, arm, fore, hand, side] of ARMS) {
    // out again by whatever an elbow lost to the ribs, or a hand to the hips
    const elbow = beside(was, fore, BONE.spine3, side) - beside(now, fore, BONE.spine3, side)
    const wrist = beside(was, hand, BONE.pelvis, side) - beside(now, hand, BONE.pelvis, side)
    const down = (b: number): number => Math.max(0.12, now.pos[arm * 3 + 1] - now.pos[b * 3 + 1])
    // (only an arm that hangs: a raised guard is in front of the body, and its hands keep their line)
    if (now.pos[hand * 3 + 1] > now.pos[fore * 3 + 1]) continue
    const out = Math.max(elbow / down(fore), wrist / down(hand))
    if (out > 0) turnBone(p, arm, 0, 0, 1, Math.min(0.06, out) * side)
  }
  if (m.hips === 0) return
  for (const i of [0, 1] as const) {
    for (let k = 0; k < 3; k++) foot[k] = was.pos[FEET[i] * 3 + k]
    quatCopy(sole, 0, was.turn, FEET[i] * 4)
    solveLeg(p, now, rest, i, foot, null, sole)
  }
}
