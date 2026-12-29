// A wound on a finished pose of the motion library (pure, in place). The boots stay exactly where they stand.
import { quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatNormalize, ramp } from '../../game/motion-math.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, parentTurn, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { WOUND } from './rules.ts'

const J = makeJoints()
const FEET = [new Float32Array(3), new Float32Array(3)] as const
const SOLES = [new Float32Array(4), new Float32Array(4)] as const
const ANKLES = [BONE.footL, BONE.footR] as const
/** upper arm, forearm, hand; [0] the left arm */
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const
const KEPT = new Float32Array(12)
const Q = new Float32Array(16)
/** the trunk's left and forward over the ground, the hand's goal, the elbow's */
const LEFT = new Float32Array(3)
const FORE = new Float32Array(3)
const GOAL = new Float32Array(3)
const ELBOW = new Float32Array(3)

/** The arm further back in this pose: the one that can be spared. 0 = left, 1 = right. */
export function spareArm(p: Pose, rest: RigRest): 0 | 1 {
  placeJoints(J, p, rest, FINGER_START)
  return J.pos[BONE.handL * 3 + 2] < J.pos[BONE.handR * 3 + 2] ? 0 : 1
}

/** Turns `bone` so that the joint `end`, which hangs on it, lies in the direction of `to` (figure space). */
function aim(p: Pose, bone: number, end: number, to: Float32Array): void {
  const a = bone * 3
  const b = end * 3
  const { pos } = J
  quatBetween(Q, 0, pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], to[0] - pos[a], to[1] - pos[a + 1], to[2] - pos[a + 2])
  parentTurn(Q, 4, p, bone)
  quatMul(Q, 8, Q, 0, Q, 4)
  quatInvMul(Q, 8, Q, 4, Q, 8)
  quatMul(p.rot, bone * 4, Q, 8, p.rot, bone * 4)
  quatNormalize(p.rot, bone * 4)
}

/** Brings the hand of `side` to the ribs on its own side, `k` (0..1) of the way there. */
function hold(p: Pose, rest: RigRest, side: 0 | 1, k: number): void {
  const [arm, fore, hand] = ARMS[side]
  const out = side === 0 ? 1 : -1
  const m = rest.leg
  const H = WOUND.hand
  const { pos } = J
  for (let i = 0; i < 3; i++) quatCopy(KEPT, i * 4, p.rot, ARMS[side][i] * 4)
  placeJoints(J, p, rest, FINGER_START)

  const l = BONE.armL * 3
  const r = BONE.armR * 3
  const lx = pos[l] - pos[r]
  const lz = pos[l + 2] - pos[r + 2]
  const n = Math.sqrt(lx * lx + lz * lz) || 1
  LEFT[0] = lx / n
  LEFT[2] = lz / n
  FORE[0] = -LEFT[2]
  FORE[2] = LEFT[0]
  const rib = BONE.spine2 * 3
  for (let i = 0; i < 3; i++) GOAL[i] = pos[rib + i] + (LEFT[i] * out * H.out + FORE[i] * H.ahead) * m
  GOAL[1] += H.up * m

  // where the elbow has to be for that: out to the side and low
  const s = arm * 3
  const e = fore * 3
  const h = hand * 3
  const upper = Math.sqrt((pos[e] - pos[s]) ** 2 + (pos[e + 1] - pos[s + 1]) ** 2 + (pos[e + 2] - pos[s + 2]) ** 2)
  const lower = Math.sqrt((pos[h] - pos[e]) ** 2 + (pos[h + 1] - pos[e + 1]) ** 2 + (pos[h + 2] - pos[e + 2]) ** 2)
  let dx = GOAL[0] - pos[s]
  let dy = GOAL[1] - pos[s + 1]
  let dz = GOAL[2] - pos[s + 2]
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
  const d = Math.min(Math.max(far, Math.abs(upper - lower) + 0.02), upper + lower - 0.01)
  dx /= far
  dy /= far
  dz /= far
  let px = LEFT[0] * out - FORE[0] * 0.55
  let py = -0.45
  let pz = LEFT[2] * out - FORE[2] * 0.55
  const along = px * dx + py * dy + pz * dz
  px -= dx * along
  py -= dy * along
  pz -= dz * along
  const pn = Math.sqrt(px * px + py * py + pz * pz) || 1
  const near = (upper * upper - lower * lower + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, upper * upper - near * near)) / pn
  ELBOW[0] = pos[s] + dx * near + px * off
  ELBOW[1] = pos[s + 1] + dy * near + py * off
  ELBOW[2] = pos[s + 2] + dz * near + pz * off

  aim(p, arm, fore, ELBOW)
  placeJoints(J, p, rest, FINGER_START)
  aim(p, fore, hand, GOAL)
  for (let i = 0; i < 3; i++) quatMix(p.rot, ARMS[side][i] * 4, KEPT, i * 4, p.rot, ARMS[side][i] * 4, k)
}

/**
 * `k`: how much of the wound shows (0..1). `side`: the arm that goes to the ribs. `breath`: -1 (out) .. 1 (in).
 * `sway`: -1 .. 1, a body that can hardly be kept still.
 */
export function layWound(p: Pose, rest: RigRest, k: number, side: 0 | 1, breath: number, sway: number): void {
  if (k <= 0.001) return
  placeJoints(J, p, rest, BONE.ballR + 1)
  for (let i = 0; i < 2; i++) {
    for (let n = 0; n < 3; n++) FEET[i][n] = J.pos[ANKLES[i] * 3 + n]
    for (let n = 0; n < 4; n++) SOLES[i][n] = J.turn[ANKLES[i] * 4 + n]
  }
  const out = side === 0 ? 1 : -1
  const fold = WOUND.fold * k
  const tip = -WOUND.tip * out * k
  const air = WOUND.ribs * breath * k
  turnBone(p, BONE.spine1, 1, 0, 0, fold * 0.35)
  turnBone(p, BONE.spine2, 1, 0, 0, fold * 0.35)
  turnBone(p, BONE.spine3, 1, 0, 0, fold * 0.3 - air)
  turnBone(p, BONE.spine2, 0, 0, 1, tip)
  // the head hangs, but the eyes stay on the fight
  const back = -(fold - WOUND.hang * k) + air
  turnBone(p, BONE.neck, 1, 0, 0, back * 0.5)
  turnBone(p, BONE.head, 1, 0, 0, back * 0.5)
  turnBone(p, BONE.neck, 0, 0, 1, -tip * 0.6)
  const lift = WOUND.shoulders * breath * k
  turnBone(p, BONE.clavL, 0, 0, 1, lift)
  turnBone(p, BONE.clavR, 0, 0, 1, -lift)
  turnBone(p, side === 0 ? BONE.armR : BONE.armL, 1, 0, 0, WOUND.guard * k)
  hold(p, rest, side, ramp(k, 0, WOUND.hold))

  p.hips[0] += (WOUND.sway * sway * k) / rest.leg
  p.hips[1] -= ((WOUND.sink - 0.008 * breath) * k) / rest.leg
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, FEET[0], null, SOLES[0])
  solveLeg(p, J, rest, 1, FEET[1], null, SOLES[1])
}
