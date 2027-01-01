// The figures of rules.ts as poses (pure): made from two poses the body has already, its element's guard and how it stands at
// home, so every fighter keeps their own hands, build and carriage. Boots that are set down stay where they are.
//
// Space: x = the soldier's left, y = up, z = the way they face; metres for a leg of 0.86 m, scaled to the body's.
import { curve, solveArm } from '../../game/motion-fallback.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp01, mix, quatCopy, quatMix, quatMulInv, quatTurn, smooth } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { FIGURES, type FigureId } from './rules.ts'

const RAD = Math.PI / 180
const LEG = 0.86
const TURN = Math.PI * 2

/** What is laid over a stance. Metres and degrees. */
export interface Over {
  /** hips up, to the left, ahead */
  up?: number
  side?: number
  ahead?: number
  /** the back bent forward, the trunk turned to the left, the head bowed and turned to the left, the shoulders drawn up */
  back?: number
  turn?: number
  nod?: number
  look?: number
  lift?: number
  /** wrists as if the soldier stood upright; the chest carries them. Left out: the arms hang, or stay as they are */
  left?: readonly number[]
  right?: readonly number[]
  /** out to their side, up, ahead: where the elbows go */
  elbow?: readonly [number, number, number]
  /** the arms go on hanging though the back is bent */
  hang?: boolean
}

export interface Stances {
  /** fists up, as the crowd's own soldier waits */
  guard: Pose
  /** at home: tall, the arms hanging */
  calm: Pose
  rest: RigRest
  /** the fingers of a fist (from FINGER_START on), four numbers a bone */
  fist: Float32Array
}

const J = makeJoints()
const Q = new Float32Array(12)
const V = new Float32Array(6)
export const feetOf = (p: Pose, rest: RigRest): { at: Float32Array[]; turn: Float32Array[] } => {
  placeJoints(J, p, rest, FINGER_START)
  return {
    at: LEG_BONES.map(({ foot }) => J.pos.slice(foot * 3, foot * 3 + 3)),
    turn: LEG_BONES.map(({ foot }) => J.turn.slice(foot * 4, foot * 4 + 4)),
  }
}

/** `w` over `base`, the boots where `on` has them. */
export function lay(o: Pose, base: Pose, w: Over, rest: RigRest, on: ReturnType<typeof feetOf>): Pose {
  const k = rest.leg / LEG
  copyPose(o, base)
  const { up = 0, side = 0, ahead = 0, back = 0, turn = 0, nod = 0, look = 0, lift = 0 } = w
  o.hips[0] += (side * k) / rest.leg
  o.hips[1] += (up * k) / rest.leg
  o.hips[2] += (ahead * k) / rest.leg
  turnBone(o, BONE.pelvis, 0, 1, 0, turn * 0.35 * RAD)
  turnBone(o, BONE.spine2, 0, 1, 0, turn * 0.65 * RAD)
  turnBone(o, BONE.pelvis, 1, 0, 0, back * 0.3 * RAD)
  for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBone(o, b, 1, 0, 0, ((back * 0.7) / 3) * RAD)
  // (the eyes stay ahead while the trunk turns)
  turnBone(o, BONE.neck, 0, 1, 0, (look * 0.45 - turn * 0.6) * RAD)
  turnBone(o, BONE.head, 0, 1, 0, look * 0.55 * RAD)
  turnBone(o, BONE.neck, 1, 0, 0, nod * 0.45 * RAD)
  turnBone(o, BONE.head, 1, 0, 0, nod * 0.55 * RAD)
  turnBone(o, BONE.clavL, 0, 0, 1, lift * RAD)
  turnBone(o, BONE.clavR, 0, 0, 1, -lift * RAD)
  if (w.hang) for (const b of [BONE.armL, BONE.armR]) turnBone(o, b, 1, 0, 0, -back * 0.9 * RAD)

  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) solveLeg(o, J, rest, s, on.at[s], null, on.turn[s])

  if (w.left || w.right) {
    const c = BONE.spine3
    const home = homeOf(rest)
    placeJoints(J, o, rest, FINGER_START)
    quatMulInv(Q, 0, J.turn, c * 4, home, 3)
    const [cx, cy, cz] = [J.pos[c * 3], J.pos[c * 3 + 1], J.pos[c * 3 + 2]]
    const e = w.elbow ?? [1, -0.4, 0]
    for (const s of [0, 1] as const) {
      const to = s ? w.right : w.left
      if (!to) continue
      quatTurn(V, 0, Q, 0, to[0] * k - home[0], to[1] * k - home[1], to[2] * k - home[2])
      quatTurn(V, 3, Q, 0, (s ? -1 : 1) * e[0], e[1], e[2])
      solveArm(o, J, s, [cx + V[0], cy + V[1], cz + V[2]], [V[3], V[4], V[5]])
    }
  }
  return o
}

/** The chest of a body at rest: where it is (3) and how it is turned (4). */
const HOME = new WeakMap<RigRest, Float32Array>()
function homeOf(rest: RigRest): Float32Array {
  let h = HOME.get(rest)
  if (!h) {
    const j = placeJoints(makeJoints(), restPose(makePose(), rest), rest, FINGER_START)
    const c = BONE.spine3
    HOME.set(rest, (h = Float32Array.from([...j.pos.slice(c * 3, c * 3 + 3), ...j.turn.slice(c * 4, c * 4 + 4)])))
  }
  return h
}

/** From one stance to another: the trunk goes ahead, and the boots walk over one after the other. */
function between(o: Pose, a: Pose, b: Pose, u: number, rest: RigRest): Pose {
  const from = feetOf(a, rest)
  const to = feetOf(b, rest)
  mixPose(o, a, b, smooth(clamp01(u * 1.15)))
  for (const s of [0, 1] as const) {
    const w = smooth(clamp01((u - (s ? 0.42 : 0.04)) / 0.5))
    const far = Math.hypot(to.at[s][0] - from.at[s][0], to.at[s][2] - from.at[s][2])
    for (let i = 0; i < 3; i++) from.at[s][i] = mix(from.at[s][i], to.at[s][i], w)
    from.at[s][1] += Math.sin(w * Math.PI) * Math.min(0.06, far * 0.35)
    quatMix(from.turn[s], 0, from.turn[s], 0, to.turn[s], 0, w)
  }
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) solveLeg(o, J, rest, s, from.at[s], null, from.turn[s])
  return o
}

const wave = (u: number, times = 1, at = 0): number => Math.sin((u * times + at) * TURN)

/** At ease, `u` of the way round. */
const LOOK = curve([0, 0], [0.12, 0], [0.24, 26], [0.36, 24], [0.5, 0], [0.64, 0], [0.74, -22], [0.86, -20], [1, 0])
function easeOver(u: number): Over {
  const breath = wave(u, 3)
  return { side: 0.022 * wave(u), up: -0.004 - 0.003 * wave(u, 2), back: -1.2 * breath, lift: 1.1 * breath, look: LOOK(u)[0], nod: 1 + 1.2 * wave(u, 1, 0.3), turn: 1.6 * wave(u, 1, 0.1) }
}

/** Seconds do not matter here: `u` 0 is the fist before the chest, close to the guard it comes out of. */
const FIST = {
  body: curve([0, -0.035, 5, -8, 3], [0.3, 0.012, -7, 9, -13], [0.52, 0.012, -7, 9, -13], [0.8, -0.03, 3, -5, 0], [1, -0.035, 5, -8, 3]),
  right: curve([0, -0.24, 1.34, 0.3], [0.3, -0.22, 1.88, 0.1], [0.52, -0.23, 1.86, 0.11], [0.8, -0.26, 1.42, 0.29], [1, -0.24, 1.34, 0.3]),
  left: curve([0, 0.29, 1.08, 0.25], [0.3, 0.33, 1.05, 0.12], [0.52, 0.33, 1.05, 0.12], [1, 0.29, 1.08, 0.25]),
}
const ARMS = {
  body: curve([0, -0.045, 6, 0, 4], [0.32, 0.015, -8, 0, -14], [0.56, 0.012, -7, 0, -13], [0.82, -0.035, 4, 0, 1], [1, -0.045, 6, 0, 4]),
  left: curve([0, 0.27, 1.36, 0.29], [0.32, 0.4, 1.86, 0.06], [0.56, 0.38, 1.85, 0.07], [0.82, 0.3, 1.45, 0.27], [1, 0.27, 1.36, 0.29]),
  right: curve([0, -0.27, 1.34, 0.29], [0.32, -0.4, 1.84, 0.07], [0.56, -0.38, 1.86, 0.06], [0.82, -0.3, 1.43, 0.27], [1, -0.27, 1.34, 0.29]),
}

/** Spent: `u` of the way through two breaths. */
function spentOver(u: number): Over {
  const breath = wave(u, 2)
  return { up: -0.05, side: 0.008 * wave(u), back: 24 - 2.6 * breath, lift: -5 + 3 * breath, nod: 30 - 1.5 * breath, hang: true }
}

/** Picture `i` of a figure. */
export function figurePose(o: Pose, id: FigureId, i: number, st: Stances): Pose {
  const { guard, calm, rest, fist } = st
  const { pictures, loop } = FIGURES[id]
  const u = i / (loop ? pictures : pictures - 1)
  if (id === 'ease') return lay(o, calm, easeOver(u), rest, feetOf(calm, rest))
  if (id === 'spent') return lay(o, calm, spentOver(u), rest, feetOf(calm, rest))
  if (id === 'settle') return between(o, guard, figurePose(makePose(), 'ease', 0, st), u, rest)
  if (id === 'sink') {
    // (the arms come down first; the head goes last)
    const end = figurePose(makePose(), 'spent', 0, st)
    between(o, guard, end, u, rest)
    turnBone(o, BONE.head, 1, 0, 0, -14 * (1 - smooth(clamp01(u * 1.6 - 0.6))) * smooth(clamp01(u * 3)) * RAD)
    return o
  }
  // on the guard's own boots, the trunk half way to upright
  const t = id === 'fist' ? FIST : ARMS
  const [up, back, turn, nod] = t.body(u)
  const base = mixPose(makePose(), guard, calm, 0.65)
  lay(o, base, { up, back, turn, nod, left: t.left(u), right: t.right(u), elbow: [0.62, -0.78, 0.05] }, rest, feetOf(guard, rest))
  // (a fist sits straight on its forearm)
  for (const b of [BONE.handL, BONE.handR]) quatCopy(o.rot, b * 4, rest.turn, b * 4)
  o.rot.set(fist, FINGER_START * 4)
  return o
}
