// The keys of keys.ts made into a clip for one build of body: once for each, about 45 poses. Pure numbers, no three.js.
import { FPS, align, blankClip, putPose, type PoseClip } from '../../game/motion-clip.ts'
import { curve, solveArm } from '../../game/motion-fallback.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { quatAxis, quatInvMul, quatMix, quatMul, quatNormalize, quatTurn, smooth } from '../../game/motion-math.ts'
import { ROOT_TURN, makeJoints, makePose, parentTurn, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, restPoint, type RigRest } from '../../game/motion-rig.ts'
import { BACK, FOOT_L, FOOT_R, HAND_L, HAND_R, HIPS, LEG, NOD } from './keys.ts'
import { DOWN } from './rules.ts'

const RAD = Math.PI / 180
const HANDS = [BONE.handL, BONE.handR] as const
const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3] as const
const keys = { hips: curve(...HIPS), back: curve(...BACK), nod: curve(...NOD), hands: [curve(...HAND_L), curve(...HAND_R)], feet: [curve(...FOOT_L), curve(...FOOT_R)] }
const J = makeJoints()

/** The turn yaw * pitch * roll (degrees) about up, left and forward, into Q[o..]. */
function turned(q: Float32Array, o: number, yaw: number, pitch: number, roll: number): void {
  const t = new Float32Array(8)
  quatAxis(q, o, 0, 1, 0, yaw * RAD)
  quatAxis(t, 0, 1, 0, 0, pitch * RAD)
  quatMul(t, 4, q, o, t, 0)
  quatAxis(t, 0, 0, 0, 1, roll * RAD)
  quatMul(q, o, t, 4, t, 0)
}
/** A hand at rest: the way its fingers point, and the way its back faces. */
function handAt(p: Float32Array, side: 0 | 1): { along: number[]; back: number[] } {
  const s = side ? 'r' : 'l'
  const at = (b: number): number[] => [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]]
  const less = (a: number[], b: number[]): number[] => a.map((v, i) => v - b[i])
  const unit = (a: number[]): number[] => a.map((v) => v / (Math.hypot(a[0], a[1], a[2]) || 1))
  const cross = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const along = unit(less(at(boneIndex(`middle_01_${s}`)), at(HANDS[side])))
  const wide = less(at(boneIndex(`index_01_${s}`)), at(boneIndex(`pinky_01_${s}`)))
  const n = unit(cross(along, wide))
  return { along, back: side ? n : n.map((v) => -v) }
}

/** The turn that takes the frame (along a, up b) to (along c, up d). */
function frameTurn(a: number[], b: number[], c: number[], d: number[]): Float32Array {
  const q = new Float32Array(12)
  const between = (o: number, x: number[], y: number[], about: number[]): void => {
    const cr = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
    const s = cr[0] * about[0] + cr[1] * about[1] + cr[2] * about[2]
    quatAxis(q, o, about[0], about[1], about[2], Math.atan2(s, x[0] * y[0] + x[1] * y[1] + x[2] * y[2]))
  }
  const cr = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]
  const l = Math.hypot(cr[0], cr[1], cr[2])
  between(0, a, c, l > 1e-5 ? cr.map((v) => v / l) : b)
  const up = new Float32Array(3)
  quatTurn(up, 0, q, 0, b[0], b[1], b[2])
  between(4, [...up], d, c)
  quatMul(q, 8, q, 4, q, 0)
  return q.slice(8)
}

/** The pose at second `t` of the move. */
export function poseKnockdown(p: Pose, rest: RigRest, t: number): Pose {
  const k = rest.leg / LEG
  restPose(p, rest)
  const flat = placeJoints(makeJoints(), p, rest)
  const q = new Float32Array(20)

  const h = keys.hips(t)
  const at = restPoint(rest, BONE.pelvis)
  p.hips[0] = (h[0] * k - at[0]) / rest.leg
  p.hips[1] = (h[1] * k - at[1]) / rest.leg
  p.hips[2] = (h[2] * k - at[2]) / rest.leg
  turned(q, 0, h[3], h[4], h[5])
  quatMul(q, 4, q, 0, flat.turn, BONE.pelvis * 4)
  quatInvMul(p.rot, BONE.pelvis * 4, ROOT_TURN, 0, q, 4)
  quatNormalize(p.rot, BONE.pelvis * 4)

  // about the trunk's own lines, a third at each joint
  const [curl, side, twist] = keys.back(t)
  const axis = new Float32Array(9)
  quatTurn(axis, 0, q, 0, 1, 0, 0)
  quatTurn(axis, 3, q, 0, 0, 0, 1)
  quatTurn(axis, 6, q, 0, 0, 1, 0)
  const own = (bone: number, pitch: number, roll: number, yaw: number): void => {
    turnBone(p, bone, axis[0], axis[1], axis[2], pitch * RAD)
    turnBone(p, bone, axis[3], axis[4], axis[5], roll * RAD)
    turnBone(p, bone, axis[6], axis[7], axis[8], yaw * RAD)
  }
  for (const b of SPINE) own(b, curl / 3, side / 3, twist / 3)
  const [nod, look] = keys.nod(t)
  own(BONE.neck, nod * 0.45, 0, look * 0.4)
  own(BONE.head, nod * 0.55, 0, look * 0.6)

  for (const s of [0, 1] as const) {
    const [x, y, z, ex, ey, ez, down] = keys.hands[s](t)
    placeJoints(J, p, rest, FINGER_START)
    solveArm(p, J, s, [x * k, y * k, z * k], [ex, ey, ez])
    if (down <= 0) continue
    // the palm on the ground, the fingers on outward and a little back
    placeJoints(J, p, rest, FINGER_START)
    const { along, back } = handAt(flat.pos, s)
    const out = s ? -1 : 1
    const n = Math.hypot(0.9, 0.45)
    const lay = frameTurn(along, back, [(out * 0.9) / n, 0, -0.45 / n], [0, 1, 0])
    quatMul(q, 8, lay, 0, flat.turn, HANDS[s] * 4)
    parentTurn(q, 12, p, HANDS[s])
    quatInvMul(q, 16, q, 12, q, 8)
    quatNormalize(q, 16)
    quatMix(p.rot, HANDS[s] * 4, p.rot, HANDS[s] * 4, q, 16, smooth(down))
  }
  for (const s of [0, 1] as const) {
    const [x, y, z, yaw, toes, kx, ky, kz] = keys.feet[s](t)
    placeJoints(J, p, rest, FINGER_START)
    turned(q, 0, yaw, -toes, 0)
    quatMul(q, 4, q, 0, flat.turn, LEG_BONES[s].foot * 4)
    solveLeg(p, J, rest, s, [x * k, y * k, z * k], [kx, ky, kz], [q[4], q[5], q[6], q[7]])
  }
  return p
}

/** The whole move for this body. */
export function bakeKnockdown(rest: RigRest): PoseClip {
  const frames = Math.round(DOWN * FPS) + 1
  const c = blankClip('Knocked_Flat', frames, false)
  const p = makePose()
  for (let f = 0; f < frames; f++) {
    poseKnockdown(p, rest, f / FPS)
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
  }
  return align(c)
}
