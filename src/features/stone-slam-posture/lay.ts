// The posture of a blow into the ground, laid on a finished pose of the motion library (pure, in place). The boots stay exactly
// where they stand, and the fist that strikes the ground still does.
import { solveLeg } from '../../game/motion-legs.ts'
import { clamp, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatNormalize, quatTurn, ramp } from '../../game/motion-math.ts'
import { makeJoints, parentTurn, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { SLAM, soften } from './rules.ts'

const J = makeJoints()
const FEET = [new Float32Array(3), new Float32Array(3)] as const
const SOLES = [new Float32Array(4), new Float32Array(4)] as const
const ANKLES = [BONE.footL, BONE.footR] as const
const TRUNK = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.spine3] as const
/** upper arm, forearm, hand; [0] the left arm */
const ARMS = [[BONE.armL, BONE.foreL, BONE.handL], [BONE.armR, BONE.foreR, BONE.handR]] as const
/** where the wrists were, and how the hands were turned (figure space) */
const FISTS = [new Float32Array(3), new Float32Array(3)] as const
const PALMS = [new Float32Array(4), new Float32Array(4)] as const
const KEPT = new Float32Array(12)
const Q = new Float32Array(16)
const FACE = new Float32Array(3)
const GOAL = new Float32Array(3)
const ELBOW = new Float32Array(3)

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

/** Puts the wrist of `side` back to the height it was at (`FISTS`), `k` (0..1) of the way there, as far out as the arm reaches. */
function strike(p: Pose, rest: RigRest, side: 0 | 1, k: number, steady: number): void {
  if (k <= 0.001) return
  const arm = ARMS[side][0]
  const fore = ARMS[side][1]
  const hand = ARMS[side][2]
  const { pos } = J
  const s = arm * 3
  const e = fore * 3
  const h = hand * 3
  const f = FISTS[side]
  for (let i = 0; i < 3; i++) quatCopy(KEPT, i * 4, p.rot, ARMS[side][i] * 4)

  let ux = pos[e] - pos[s]
  let uy = pos[e + 1] - pos[s + 1]
  let uz = pos[e + 2] - pos[s + 2]
  const upper = Math.sqrt(ux * ux + uy * uy + uz * uz)
  let lx = pos[h] - pos[e]
  let ly = pos[h + 1] - pos[e + 1]
  let lz = pos[h + 2] - pos[e + 2]
  const lower = Math.sqrt(lx * lx + ly * ly + lz * lz)
  const long = (upper + lower) * SLAM.reach

  // at its height; toward the shoulder over the ground as far as the arm asks for
  // (both limits are neared, not run into: an arm all but straight flips at the elbow for a centimetre at the hand)
  const down = soften(pos[s + 1] - f[1], long * SLAM.soft, long * 0.995)
  lx = f[0] - pos[s]
  lz = f[2] - pos[s + 2]
  const flat = Math.sqrt(lx * lx + lz * lz) || 1e-6
  const room = Math.sqrt(Math.max(0, long * long - down * down))
  const out = soften(flat, room * 0.4, room) / flat
  let dx = lx * out
  let dy = -down
  let dz = lz * out
  const far = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), Math.abs(upper - lower) + 0.02)
  GOAL[0] = pos[s] + dx
  GOAL[1] = pos[s + 1] + dy
  GOAL[2] = pos[s + 2] + dz
  dx /= far
  dy /= far
  dz /= far
  // the elbow stays on the side it is on; out from the body and back where the arm is too straight to have one
  const free = SLAM.elbow
  ux += (side === 0 ? free[0] : -free[0]) * upper * steady
  uy += free[1] * upper * steady
  uz += free[2] * upper * steady
  ly = ux * dx + uy * dy + uz * dz
  ux -= dx * ly
  uy -= dy * ly
  uz -= dz * ly
  const side1 = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6
  const near = (upper * upper - lower * lower + far * far) / (2 * far)
  const off = Math.sqrt(Math.max(0, upper * upper - near * near)) / side1
  ELBOW[0] = pos[s] + dx * near + ux * off
  ELBOW[1] = pos[s + 1] + dy * near + uy * off
  ELBOW[2] = pos[s + 2] + dz * near + uz * off
  aim(p, arm, fore, ELBOW)
  placeJoints(J, p, rest, FINGER_START)
  aim(p, fore, hand, GOAL)
  // (the fist lands the way it was turned)
  parentTurn(Q, 0, p, hand)
  quatInvMul(p.rot, hand * 4, Q, 0, PALMS[side], 0)
  quatNormalize(p.rot, hand * 4)
  for (let i = 0; i < 3; i++) quatMix(p.rot, ARMS[side][i] * 4, KEPT, i * 4, p.rot, ARMS[side][i] * 4, k)
}

/** How far the trunk is folded forward (radians from upright, hips to neck), with the joints as `J` has them; 0 when it leans back. */
function folded(): number {
  const a = BONE.pelvis * 3
  const b = BONE.neck * 3
  const { pos } = J
  const x = pos[b] - pos[a]
  const z = pos[b + 2] - pos[a + 2]
  return z <= 0 ? 0 : Math.atan2(Math.sqrt(x * x + z * z), pos[b + 1] - pos[a + 1])
}

/** How surely this hand strikes the ground (0..1), by where it was. */
const fist = (side: 0 | 1): number => 1 - ramp(FISTS[side][1], SLAM.fist[0], SLAM.fist[1])

/** How far this arm, hanging straight down, ends over the height its wrist struck at (m). */
function short(side: 0 | 1): number {
  const s = ARMS[side][0] * 3
  const e = ARMS[side][1] * 3
  const h = ARMS[side][2] * 3
  const { pos } = J
  let long = 0
  for (let a = s, b = e, i = 0; i < 2; i++, a = e, b = h) {
    const x = pos[b] - pos[a]
    const y = pos[b + 1] - pos[a + 1]
    const z = pos[b + 2] - pos[a + 2]
    long += Math.sqrt(x * x + y * y + z * z)
  }
  return Math.max(0, pos[s + 1] - long * SLAM.reach - FISTS[side][1] + 0.03)
}

/** `k`: how much of it (0..1). Returns by how much the trunk came up (radians). */
export function laySlam(p: Pose, rest: RigRest, k: number): number {
  if (k <= 0.001) return 0
  placeJoints(J, p, rest, FINGER_START)
  const { pos, turn } = J
  const fold = folded()
  const up = (fold - soften(fold, SLAM.fold[0], SLAM.fold[1])) * k
  if (up <= 0.0005) return 0
  for (let i = 0; i < 2; i++) {
    const a = ANKLES[i]
    const h = ARMS[i][2]
    for (let n = 0; n < 3; n++) {
      FEET[i][n] = pos[a * 3 + n]
      FISTS[i][n] = pos[h * 3 + n]
    }
    quatCopy(SOLES[i], 0, turn, a * 4)
    quatCopy(PALMS[i], 0, turn, h * 4)
  }
  // about the level line square to the way the trunk lies, back toward upright
  const a = BONE.pelvis * 3
  const b = BONE.neck * 3
  const x = pos[b] - pos[a]
  const z = pos[b + 2] - pos[a + 2]
  const n = Math.sqrt(x * x + z * z) || 1
  for (let i = 0; i < 4; i++) turnBone(p, TRUNK[i], -z / n, 0, x / n, up * SLAM.share[i])
  p.hips[1] -= (SLAM.sink * Math.min(1, up / SLAM.fold[1])) / rest.leg

  // an arm that falls short: its shoulder goes down for it, the other comes up
  placeJoints(J, p, rest, FINGER_START)
  let drop = 0
  for (let i = 0; i < 2; i++) drop += (i === 0 ? -1 : 1) * short(i as 0 | 1) * fist(i as 0 | 1)
  drop = clamp(drop * SLAM.shoulder[0], -SLAM.shoulder[1], SLAM.shoulder[1]) * k
  for (let i = 1; i < 4; i++) turnBone(p, TRUNK[i], x / n, 0, z / n, drop / 3)

  // the face: to the foe, not to the floor. (In the bones' own rest the head faces ahead, so its turn against that says where it looks.)
  placeJoints(J, p, rest, FINGER_START)
  const q = BONE.head * 4
  faceOf(rest)
  quatTurn(FACE, 0, turn, q, AHEAD[0], AHEAD[1], AHEAD[2])
  // (past straight down it goes on counting: a tucked head looks at its own feet)
  const look = Math.atan2(-FACE[1], (FACE[0] * x + FACE[2] * z) / n)
  const lift = clamp((look - soften(look, SLAM.gaze[0], SLAM.gaze[1])) * Math.min(1, up / (SLAM.fold[1] * 0.25)), 0, SLAM.nod) * k
  if (lift > 0.0005) {
    turnBone(p, BONE.neck, -z / n, 0, x / n, lift * 0.5)
    turnBone(p, BONE.head, -z / n, 0, x / n, lift * 0.5)
  }

  placeJoints(J, p, rest, FINGER_START)
  // the fist on the ground; the other hand is drawn to the hip, or it goes up behind like a wing as its shoulder rises
  const much = k * Math.min(1, up / (SLAM.fold[1] * 0.25))
  for (let i = 0; i < 2; i++) {
    const down = fist(i as 0 | 1)
    FISTS[i][1] += SLAM.spare * (1 - down)
    strike(p, rest, i as 0 | 1, much, down + SLAM.steady * (1 - down))
  }
  placeJoints(J, p, rest, BONE.ballR + 1)
  solveLeg(p, J, rest, 0, FEET[0], null, SOLES[0])
  solveLeg(p, J, rest, 1, FEET[1], null, SOLES[1])
  return up
}

/** The figure's ahead in the head bone's own space, for the body it was last asked for. */
const AHEAD = new Float32Array(3)
let faced: RigRest | null = null
function faceOf(rest: RigRest): void {
  if (faced === rest) return
  faced = rest
  const o = makeJoints()
  placeJoints(o, { rot: Float32Array.from(rest.turn), hips: new Float32Array(3) } as Pose, rest, FINGER_START)
  const i = BONE.head * 4
  Q[12] = -o.turn[i]
  Q[13] = -o.turn[i + 1]
  Q[14] = -o.turn[i + 2]
  Q[15] = o.turn[i + 3]
  quatTurn(AHEAD, 0, Q, 12, 0, 0, 1)
}
