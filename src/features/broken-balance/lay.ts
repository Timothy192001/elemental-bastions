// A broken Balance on a finished pose of the motion library (pure, in place). The boots stay exactly where they stand.
import { quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatNormalize } from '../../game/motion-math.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, parentTurn, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { BROKEN } from './rules.ts'

const J = makeJoints()
const FEET = [new Float32Array(3), new Float32Array(3)] as const
const SOLES = [new Float32Array(4), new Float32Array(4)] as const
const ANKLES = [BONE.footL, BONE.footR] as const
/** upper arm, forearm, hand; [0] the left arm */
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const
const KEPT = new Float32Array(12)
const Q = new Float32Array(16)
/** the trunk's left over the ground (x, z); forward is (-z, x) of it */
const LEFT = new Float32Array(2)

/** Turns `bone` so that the joint `end`, which hangs on it, lies `out` to the side `s` (1 left, -1 right), `up` and `ahead` of it. */
function aim(p: Pose, bone: number, end: number, s: number, dir: readonly number[], swing: number): void {
  const a = bone * 3
  const b = end * 3
  const { pos } = J
  const out = dir[0] * s + swing * 0.6
  const ahead = dir[2] + swing
  quatBetween(Q, 0, pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2],
    LEFT[0] * out - LEFT[1] * ahead, dir[1], LEFT[1] * out + LEFT[0] * ahead)
  parentTurn(Q, 4, p, bone)
  quatMul(Q, 8, Q, 0, Q, 4)
  quatInvMul(Q, 8, Q, 4, Q, 8)
  quatMul(p.rot, bone * 4, Q, 8, p.rot, bone * 4)
  quatNormalize(p.rot, bone * 4)
}

/**
 * `k`: how far they have given way (0..1). `round`: where they are in their sway (radians), `breath`: -1 (out) .. 1 (in),
 * `loose`: how much they sway and breathe at all (0 with "reduce motion").
 */
export function laySlump(p: Pose, rest: RigRest, k: number, round: number, breath: number, loose: number): void {
  if (k <= 0.001) return
  placeJoints(J, p, rest, BONE.ballR + 1)
  for (let i = 0; i < 2; i++) {
    for (let n = 0; n < 3; n++) FEET[i][n] = J.pos[ANKLES[i] * 3 + n]
    for (let n = 0; n < 4; n++) SOLES[i][n] = J.turn[ANKLES[i] * 4 + n]
  }
  const side = Math.sin(round) * loose
  const fore = Math.cos(round) * loose
  const fold = BROKEN.fold * k
  const air = BROKEN.ribs * breath * loose * k
  const tip = BROKEN.tip * side * k
  turnBone(p, BONE.spine1, 1, 0, 0, fold * 0.35)
  turnBone(p, BONE.spine2, 1, 0, 0, fold * 0.35)
  turnBone(p, BONE.spine3, 1, 0, 0, fold * 0.3 - air)
  turnBone(p, BONE.spine2, 0, 0, 1, -tip)
  // the head hangs, late on the trunk's sway
  turnBone(p, BONE.neck, 1, 0, 0, BROKEN.hang * k * 0.5)
  turnBone(p, BONE.head, 1, 0, 0, BROKEN.hang * k * 0.5)
  turnBone(p, BONE.head, 0, 0, 1, -BROKEN.tip * Math.sin(round - 0.8) * loose * k)
  const lift = BROKEN.shoulders * breath * loose * k
  turnBone(p, BONE.clavL, 0, 0, 1, lift)
  turnBone(p, BONE.clavR, 0, 0, 1, -lift)

  // the arms: whatever they held up, they hang now
  placeJoints(J, p, rest, FINGER_START)
  const { pos } = J
  const lx = pos[BONE.armL * 3] - pos[BONE.armR * 3]
  const lz = pos[BONE.armL * 3 + 2] - pos[BONE.armR * 3 + 2]
  const n = Math.sqrt(lx * lx + lz * lz) || 1
  LEFT[0] = lx / n
  LEFT[1] = lz / n
  for (let i = 0; i < 2; i++) {
    const arm = ARMS[i]
    const s = i === 0 ? 1 : -1
    // (the sway carries the arms with it, a little late, one ahead of the other)
    const swing = BROKEN.swing * Math.sin(round - 1.1 - i * 0.7) * loose
    for (let b = 0; b < 3; b++) quatCopy(KEPT, b * 4, p.rot, arm[b] * 4)
    aim(p, arm[0], arm[1], s, BROKEN.upper, swing * 0.6)
    placeJoints(J, p, rest, FINGER_START)
    aim(p, arm[1], arm[2], s, BROKEN.fore, swing)
    // the wrist goes slack
    quatCopy(p.rot, arm[2] * 4, rest.turn, arm[2] * 4)
    for (let b = 0; b < 3; b++) quatMix(p.rot, arm[b] * 4, KEPT, b * 4, p.rot, arm[b] * 4, k)
  }

  p.hips[0] += (BROKEN.sway[0] * side * k) / rest.leg
  p.hips[1] += (-BROKEN.low - p.hips[1] + (0.01 * breath * loose) / rest.leg) * k
  p.hips[2] += (BROKEN.sway[1] * fore * k) / rest.leg
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, FEET[0], null, SOLES[0])
  solveLeg(p, J, rest, 1, FEET[1], null, SOLES[1])
}
