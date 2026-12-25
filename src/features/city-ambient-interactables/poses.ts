// The hero's body for it, laid over however they stand (pure): the right hand led to a place in the world, or both legs
// folded onto the bench with the boots left where they are. The way src/features/hero-emotes does it, for two things only.
//
// Figure space: x = the hero's left, y = up, z = the way they face, metres.
import { solveArm } from '../../game/motion-fallback.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp01, mix, quatAxis, quatBetween, quatCopy, quatInvMul, quatMul, quatNormalize, quatTurn, smooth } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, type RigRest } from '../../game/motion-rig.ts'
import { DOING } from './doing.ts'
import { SIZE, STAND, type Kind } from './places.ts'

export type Vec = readonly [number, number, number]
const RAD = Math.PI / 180

const J = makeJoints()
const Q = new Float32Array(24)
const V = new Float32Array(3)
const FEET = new Float32Array(6)
const FEET_TURN = new Float32Array(8)

const unit = (x: number, y: number, z: number): Vec => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
const cross = (a: Vec, b: Vec): Vec => unit(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

/** Per body, per hand (left, right): the way its fingers point and its palm looks, in the hand's own space. */
const HANDS = new WeakMap<RigRest, readonly (readonly [Vec, Vec])[]>()
function handsOf(rest: RigRest): readonly (readonly [Vec, Vec])[] {
  let h = HANDS.get(rest)
  if (h) return h
  placeJoints(J, restPose(makePose(), rest), rest, FINGER_START)
  h = ['l', 'r'].map((s) => {
    const at = (name: string): Vec => {
      const i = boneIndex(`${name}_01_${s}`) * 3
      return [rest.offset[i], rest.offset[i + 1], rest.offset[i + 2]]
    }
    const [i, p] = [at('index'), at('pinky')]
    const point = unit(...at('middle'))
    const palm = cross(point, [i[0] - p[0], i[1] - p[1], i[2] - p[2]])
    return [point, s === 'l' ? palm : [-palm[0], -palm[1], -palm[2]]] as const
  })
  HANDS.set(rest, h)
  return h
}

/** Hand `s` turned so that its fingers point along `point` and its palm looks along `palm`, by `k`. `J` is true for `o`. */
function turnHand(o: Pose, rest: RigRest, s: 0 | 1, point: Vec, palm: Vec, k: number): void {
  const [fore, hand] = s ? [BONE.foreR, BONE.handR] : [BONE.foreL, BONE.handL]
  placeJoints(J, o, rest, FINGER_START)
  const [f, p] = handsOf(rest)[s]
  const [c, d] = [unit(...point), unit(...palm)]
  quatBetween(Q, 0, f[0], f[1], f[2], c[0], c[1], c[2])
  quatTurn(V, 0, Q, 0, p[0], p[1], p[2])
  const [x, y, z] = c
  const a = V[0] * x + V[1] * y + V[2] * z
  const b = d[0] * x + d[1] * y + d[2] * z
  const u: Vec = [V[0] - x * a, V[1] - y * a, V[2] - z * a]
  const w: Vec = [d[0] - x * b, d[1] - y * b, d[2] - z * b]
  const turn = Math.atan2(x * (u[1] * w[2] - u[2] * w[1]) + y * (u[2] * w[0] - u[0] * w[2]) + z * (u[0] * w[1] - u[1] * w[0]), u[0] * w[0] + u[1] * w[1] + u[2] * w[2])
  quatAxis(Q, 4, x, y, z, turn)
  quatMul(Q, 8, Q, 4, Q, 0)
  quatInvMul(Q, 8, J.turn, fore * 4, Q, 8)
  const h = hand * 4
  const sign = o.rot[h] * Q[8] + o.rot[h + 1] * Q[9] + o.rot[h + 2] * Q[10] + o.rot[h + 3] * Q[11] < 0 ? -1 : 1
  for (let i = 0; i < 4; i++) o.rot[h + i] = mix(o.rot[h + i], Q[8 + i] * sign, k)
  quatNormalize(o.rot, h)
}

function keepFeet(o: Pose, rest: RigRest): void {
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    const b = LEG_BONES[s].foot
    for (let i = 0; i < 3; i++) FEET[s * 3 + i] = J.pos[b * 3 + i]
    quatCopy(FEET_TURN, s * 4, J.turn, b * 4)
  }
}
function standOnFeet(o: Pose, rest: RigRest, knees: number): void {
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    solveLeg(o, J, rest, s, FEET.subarray(s * 3, s * 3 + 3), knees ? [(s ? -1 : 1) * 0.16 * knees, 0, 1] : null, FEET_TURN.subarray(s * 4, s * 4 + 4))
  }
}

/** How the free hand is held and how the body goes along: [fingers, palm, back bent forward (degrees)]. */
const HOLD: Readonly<Record<Exclude<Kind, 'bench'>, readonly [Vec, Vec, number]>> = {
  bell: [[0.35, 0.85, 0.35], [1, -0.3, 0], 5],
  bird: [[0.1, -0.12, 1], [0, -1, -0.1], 13],
  brazier: [[0.25, -0.25, 1], [0.1, -1, 0], 12],
}

/** How far the hand is on its way to the thing, 0..1, at second `t`. */
export function reachOf(kind: Exclude<Kind, 'bench'>, t: number): number {
  const all = DOING.seconds[kind]
  const up = kind === 'brazier' ? 0.62 : 0.45
  const down = kind === 'brazier' ? 0.55 : 0.5
  return Math.min(smooth(clamp01(t / up)), smooth(clamp01((all - t) / down)))
}

/** `o` = the right wrist led toward `wrist`, over `base`; the boots stay. */
export function poseReach(o: Pose, base: Pose, rest: RigRest, kind: Exclude<Kind, 'bench'>, t: number, wrist: Vec): Pose {
  const [point, palm, bend] = HOLD[kind]
  const k = reachOf(kind, t)
  copyPose(o, base)
  keepFeet(o, rest)
  // (a pull goes through the knees)
  const dip = kind === 'bell' ? clamp01((1.62 - wrist[1]) / 0.42) * k : 0
  o.hips[1] -= (0.02 * k + 0.05 * dip) / rest.leg
  for (const b of [BONE.pelvis, BONE.spine1, BONE.spine2]) turnBone(o, b, 1, 0, 0, ((bend + dip * 9) / 3) * k * RAD)
  turnBone(o, BONE.spine2, 0, 1, 0, 8 * k * RAD)
  turnBone(o, BONE.neck, 1, 0, 0, (kind === 'bell' ? -22 + dip * 8 : 8) * k * RAD)
  standOnFeet(o, rest, 0)
  placeJoints(J, o, rest, FINGER_START)
  const h = BONE.handR * 3
  // on its way it goes round the body, not through it
  const arc = Math.sin(k * Math.PI)
  solveArm(o, J, 1, [mix(J.pos[h], wrist[0], k) - arc * 0.08, mix(J.pos[h + 1], wrist[1], k), mix(J.pos[h + 2], wrist[2], k) + arc * 0.07], [-0.7, -0.7, -0.15])
  turnHand(o, rest, 1, point, palm, k)
  for (let i = 4; i < FINGER_START * 4; i += 4) quatNormalize(o.rot, i)
  return o
}

/** The hip joints over the seat, and how far behind the boots they come to rest (m). */
export const SEAT = { up: SIZE.bench.seat + 0.1, back: STAND.bench - 0.02 } as const

/** `o` = `t` seconds into sitting down, over `base`. `still`: s they have sat, for the breath. */
export function poseSit(o: Pose, base: Pose, rest: RigRest, t: number, still: number): Pose {
  const u = clamp01(t / DOING.seconds.bench)
  const down = smooth(u)
  copyPose(o, base)
  keepFeet(o, rest)
  const p = BONE.pelvis * 3
  const [y, z] = [J.pos[p + 1], J.pos[p + 2]]
  o.hips[1] += ((SEAT.up - y) * down) / rest.leg
  // (back first, then down)
  o.hips[2] += ((-SEAT.back - z) * smooth(clamp01(u * 1.25))) / rest.leg
  const lean = Math.sin(u * Math.PI) * 30 + down * 3
  const breath = Math.sin(still * 1.5) * 0.7 * down
  turnBone(o, BONE.pelvis, 1, 0, 0, lean * 0.5 * RAD)
  for (const b of [BONE.spine1, BONE.spine2]) turnBone(o, b, 1, 0, 0, (lean * 0.25 - breath) * RAD)
  turnBone(o, BONE.neck, 1, 0, 0, -lean * 0.5 * RAD)
  // now and then a slow look round the plaza
  turnBone(o, BONE.head, 0, 1, 0, Math.sin(still * 0.32) * smooth(clamp01(still / 3)) * down * 24 * RAD)
  standOnFeet(o, rest, down)
  // the hands on the thighs
  const w = smooth(clamp01(u * 1.3 - 0.3))
  if (w > 0) for (const s of [0, 1] as const) {
    placeJoints(J, o, rest, FINGER_START)
    const { thigh, calf } = LEG_BONES[s]
    const h = (s ? BONE.handR : BONE.handL) * 3
    const at = (i: number): number => mix(J.pos[thigh * 3 + i], J.pos[calf * 3 + i], 0.5)
    const side = s ? -1 : 1
    solveArm(o, J, s, [mix(J.pos[h], at(0) + side * 0.02, w), mix(J.pos[h + 1], at(1) + 0.125, w), mix(J.pos[h + 2], at(2), w)], [side * 0.8, -0.5, -0.6])
    turnHand(o, rest, s, [-side * 0.2, -0.12, 1], [0, -1, 0], w)
  }
  for (let i = 4; i < FINGER_START * 4; i += 4) quatNormalize(o.rot, i)
  return o
}
