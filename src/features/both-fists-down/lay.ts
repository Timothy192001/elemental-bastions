// The posture of a blow with both fists into the ground, laid on one frame of its clip, in place (pure). The left boot stays
// exactly where it stands, the right one goes back for the knee, and the fists land where they did or a little nearer.
// It runs once for each frame of a clip, not in the game's ticks: it may allocate.
import { footing, setFoot, solveArm } from '../../game/motion-fallback.ts'
import { solveLeg } from '../../game/motion-legs.ts'
import { clamp, mix, quatInvMul, quatMix, quatNormalize, quatTurn, ramp } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, parentTurn, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { kneeling, LAY, soften, type Posture } from './rules.ts'

const J = makeJoints()
const WAS = makePose()
const Q = new Float32Array(4)
const FACE = new Float32Array(3)
const TRUNK = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.spine3] as const
/** upper arm, forearm, hand; [0] the left side */
const SIDES = [
  { arm: BONE.armL, fore: BONE.foreL, hand: BONE.handL },
  { arm: BONE.armR, fore: BONE.foreR, hand: BONE.handR },
] as const

/** The way (x, z) the back lies, and how far from upright (radians); a back that leans backwards is not folded. */
function folded(): { x: number; z: number; by: number } {
  const a = BONE.pelvis * 3
  const b = BONE.neck * 3
  const x = J.pos[b] - J.pos[a]
  const z = J.pos[b + 2] - J.pos[a + 2]
  const n = Math.hypot(x, z)
  return z <= 0 || n < 1e-6 ? { x: 0, z: 1, by: 0 } : { x: x / n, z: z / n, by: Math.atan2(n, J.pos[b + 1] - J.pos[a + 1]) }
}

/** `t`: seconds into the clip this frame is from. */
export function layPosture(p: Pose, rest: RigRest, how: Posture, t: number): void {
  placeJoints(J, p, rest, FINGER_START)
  const { x, z, by } = folded()
  const up = by - soften(by, how.fold[0], how.fold[1])
  const knee = kneeling(t, how.kneel)
  if (up <= 1e-4 && knee <= 1e-4) return
  copyPose(WAS, p)
  const k = rest.leg / LAY.leg
  const at = (bone: number): [number, number, number] => [J.pos[bone * 3], J.pos[bone * 3 + 1], J.pos[bone * 3 + 2]]
  const turned = (bone: number): number[] => [...J.turn.slice(bone * 4, bone * 4 + 4)]
  const left = { to: at(BONE.footL), sole: turned(BONE.footL) }
  const right = footing(J, rest, 1)
  const fists = SIDES.map((s) => ({ to: at(s.hand), palm: turned(s.hand) }))
  const much = Math.max(knee, Math.min(1, up / LAY.whole))

  // about the level line square to the way the back lies, toward upright
  TRUNK.forEach((bone, i) => turnBone(p, bone, -z, 0, x, up * LAY.share[i]))
  // on one knee the hips cannot sink as far as in a squat
  const high = at(BONE.pelvis)[1]
  const least = LAY.low * k + high * LAY.give
  p.hips[1] += (Math.max(0, least - high) * knee) / rest.leg
  p.hips[2] += (LAY.over * k * knee) / rest.leg

  // the face: to the foe, not to the floor
  placeJoints(J, p, rest, FINGER_START)
  const ahead = aheadOf(rest)
  quatTurn(FACE, 0, J.turn, BONE.head * 4, ahead[0], ahead[1], ahead[2])
  // (past straight down it goes on counting: a tucked head looks at its own feet)
  const look = Math.atan2(-FACE[1], FACE[0] * x + FACE[2] * z)
  const lift = clamp((look - soften(look, LAY.gaze[0], LAY.gaze[1])) * much, 0, LAY.nod)
  turnBone(p, BONE.neck, -z, 0, x, lift / 2)
  turnBone(p, BONE.head, -z, 0, x, lift / 2)
  placeJoints(J, p, rest, FINGER_START)

  SIDES.forEach((s, i) => {
    // the fist at its height; nearer over the ground where the arm does not reach so far
    const from = at(s.arm)
    const long = (Math.hypot(...minus(at(s.fore), from)) + Math.hypot(...minus(at(s.hand), at(s.fore)))) * LAY.reach
    const [hx, dy, hz] = minus(fists[i].to, from)
    // (in a squat the arms were too short for the last of it)
    const hy = dy - Math.max(0, fists[i].to[1] - LAY.wrist * k) * knee * (1 - ramp(fists[i].to[1], 0.35 * k, 0.7 * k))
    const flat = Math.hypot(hx, hz) || 1e-6
    const room = Math.sqrt(Math.max(0, long * long - hy * hy))
    const near = soften(flat, room * 0.7, room) / flat
    const m = i ? -1 : 1
    solveArm(p, J, i as 0 | 1, [from[0] + hx * near, from[1] + hy, from[2] + hz * near], [m * LAY.elbow[0], LAY.elbow[1], LAY.elbow[2]])
    parentTurn(Q, 0, p, s.hand)
    quatInvMul(p.rot, s.hand * 4, Q, 0, fists[i].palm, 0)
    quatNormalize(p.rot, s.hand * 4)
    for (const bone of [s.arm, s.fore, s.hand]) quatMix(p.rot, bone * 4, WAS.rot, bone * 4, p.rot, bone * 4, much)
  })
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, left.to, null, left.sole)
  const step = Math.sin(Math.PI * knee) * LAY.step * k
  setFoot(p, J, rest, 1, {
    x: mix(right.x, -LAY.foot[0] * k, knee),
    z: mix(right.z, -LAY.foot[1] * k, knee),
    yaw: right.yaw * (1 - knee),
    up: right.up * (1 - knee) + step,
    tip: mix(right.tip, LAY.toes, knee),
  }, right.yaw * (1 - knee * 0.7))
}

const minus = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

/** The figure's ahead in the head bone's own space. */
function aheadOf(rest: RigRest): Float32Array {
  const o = makeJoints()
  placeJoints(o, { rot: Float32Array.from(rest.turn), hips: new Float32Array(3) } as Pose, rest, FINGER_START)
  const i = BONE.head * 4
  const out = new Float32Array(3)
  quatTurn(out, 0, [-o.turn[i], -o.turn[i + 1], -o.turn[i + 2], o.turn[i + 3]], 0, 0, 0, 1)
  return out
}
