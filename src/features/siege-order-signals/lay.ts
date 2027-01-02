// One arm of a finished pose of the motion library, raised for a signal (pure, in place). The legs, the hips and the other arm's
// own turns are not touched.
import { clamp, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatNormalize } from '../../game/motion-math.ts'
import { makeJoints, parentTurn, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { SIGNAL, type Reach } from './rules.ts'

const J = makeJoints()
const Q = new Float32Array(12)
const KEPT = new Float32Array(12)
/** upper arm, forearm, hand; [0] the left arm */
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const

/** Turns `bone` so that the joint `end`, which hangs on it, lies the way `to` says from `o` on (figure space). */
function aim(p: Pose, bone: number, end: number, to: Reach, o: number): void {
  const a = bone * 3
  const b = end * 3
  const { pos } = J
  quatBetween(Q, 0, pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], to[o], to[o + 1], to[o + 2])
  parentTurn(Q, 4, p, bone)
  quatMul(Q, 8, Q, 0, Q, 4)
  quatInvMul(Q, 8, Q, 4, Q, 8)
  quatMul(p.rot, bone * 4, Q, 8, p.rot, bone * 4)
  quatNormalize(p.rot, bone * 4)
}

/** `k` (0..1) of the signal: the arm `side` along `reach`, the chest and the head turned to `bearing` (radians; 0: not at all). */
export function laySignal(p: Pose, rest: RigRest, k: number, side: 0 | 1, reach: Reach, bearing: number): void {
  if (k <= 0.001) return
  const chest = (clamp(bearing * SIGNAL.chest, -SIGNAL.chestMost, SIGNAL.chestMost) + reach[6]) * k
  turnBone(p, BONE.spine1, 0, 1, 0, chest / 3)
  turnBone(p, BONE.spine2, 0, 1, 0, chest / 3)
  turnBone(p, BONE.spine3, 0, 1, 0, chest / 3)
  const look = clamp(bearing * SIGNAL.head, -SIGNAL.headMost, SIGNAL.headMost) * k - chest
  turnBone(p, BONE.neck, 0, 1, 0, look / 2)
  turnBone(p, BONE.head, 0, 1, 0, look / 2)

  const [arm, fore, hand] = ARMS[side]
  // from the arm as the body was built, so that the hand is turned the same way out of every guard and every step
  for (let i = 0; i < 3; i++) {
    const at = ARMS[side][i] * 4
    quatCopy(KEPT, i * 4, p.rot, at)
    quatCopy(p.rot, at, rest.turn, at)
  }
  placeJoints(J, p, rest, FINGER_START)
  aim(p, arm, fore, reach, 0)
  placeJoints(J, p, rest, FINGER_START)
  aim(p, fore, hand, reach, 3)
  for (let i = 0; i < 3; i++) {
    const at = ARMS[side][i] * 4
    quatMix(p.rot, at, KEPT, i * 4, p.rot, at, k)
  }
}
