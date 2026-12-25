// The emotes as tables of keys, and `poseEmote`, which lays one over however the hero happens to stand. Pure.
//
// Space: x = the hero's left, y = up, z = the way they face (m, for a leg of 0.86 m; all of it scales with the legs).
// Hands are written down as if the hero stood upright, and are carried along by the chest: a trunk that leans or turns
// takes the arms with it, so what is clear of the robe upright is clear of it in a bow too.
import type { FactionId } from '../../bases/core/index.ts'
import { curve, solveArm } from '../../game/motion-fallback.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp01, mix, quatAxis, quatBetween, quatCopy, quatInvMul, quatMul, quatMulInv, quatNormalize, quatTurn, smooth } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, BONES, CLOTH_START, FINGER_START, PARENT, boneIndex, type RigRest } from '../../game/motion-rig.ts'

type Key = readonly number[]
type Vec = readonly [number, number, number]
/** The way the fingers point and the way the palm looks. */
export type Hand = readonly [Vec, Vec]
export type Shape = 'flat' | 'fist'

export interface Emote {
  id: EmoteId
  /** on the wheel (at most 12 letters) */
  label: string
  /** s until the hero is back at ease; `stay`: they stay at the last key until they walk off or it is asked for again */
  seconds: number
  stay?: boolean
  /** [second, hips up, hips ahead (m), back bent forward, trunk turned to the left, head down (degrees)] */
  body: readonly Key[]
  /** [second, x, y, z] of each wrist */
  left: readonly Key[]
  right: readonly Key[]
  /** where the elbows go: out to their side, up, ahead */
  elbow: Vec
  /** how each hand is held, [left, right], and [second, share] of it */
  hands: readonly [Hand, Hand]
  hold: readonly Key[]
  shape: readonly [Shape, Shape]
  /** down on the knees: [second, share] */
  sit?: readonly Key[]
}

export type EmoteId = 'bow' | 'salute' | 'meditate' | 'flex' | 'kindle' | 'tidal-sweep' | 'bedrock' | 'open-sky'

const DOWN: Vec = [0, -1, 0]
/** arms at ease, where every emote begins and ends */
const L0 = [0.32, 0.88, 0.07] as const
const R0 = [-0.32, 0.88, 0.07] as const
const SIDES: readonly [Hand, Hand] = [[DOWN, [-1, 0, 0]], [DOWN, [1, 0, 0]]]

const COMMON: readonly Emote[] = [
  {
    // hands at the seams, down from the hips with a long back, a breath, and up again
    id: 'bow', label: 'Bow', seconds: 2.9,
    body: [[0, 0, 0, 0, 0, 0], [0.9, -0.02, -0.09, 40, 0, 12], [1.6, -0.02, -0.09, 41, 0, 13], [2.6, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.9, 0.328, 0.83, 0.09], [1.6, 0.328, 0.83, 0.09], [2.6, ...L0]],
    right: [[0, ...R0], [0.9, -0.328, 0.83, 0.09], [1.6, -0.328, 0.83, 0.09], [2.6, ...R0]],
    elbow: [0.45, -0.3, -0.85], hands: SIDES, hold: [[0, 0], [0.6, 1], [2, 1], [2.7, 0]], shape: ['flat', 'flat'],
  },
  {
    // the fist laid into the open palm before the chest, and a nod
    id: 'salute', label: 'Salute', seconds: 2.9,
    body: [[0, 0, 0, 0, 0, 0], [0.6, 0, 0, -3, 0, -3], [1.25, -0.01, -0.02, 11, 0, 12], [1.7, -0.01, -0.02, 11, 0, 12], [2.5, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.32, 0.3, 1.08, 0.3], [0.65, 0.075, 1.22, 0.4], [1.9, 0.075, 1.22, 0.4], [2.25, 0.3, 1.06, 0.28], [2.7, ...L0]],
    right: [[0, ...R0], [0.32, -0.3, 1.08, 0.3], [0.65, -0.092, 1.305, 0.41], [1.9, -0.092, 1.305, 0.41], [2.25, -0.3, 1.06, 0.28], [2.7, ...R0]],
    elbow: [0.95, -0.7, 0], hands: [[[-0.2, 0.8, 0.55], [-1, -0.25, 0]], [[1, 0.05, 0.12], [0, -1, 0]]],
    hold: [[0, 0], [0.25, 0.1], [0.68, 1], [1.95, 1], [2.45, 0]], shape: ['flat', 'fist'],
  },
  {
    // down onto the knees and back on the heels, the hands open on the thighs, and quiet
    id: 'meditate', label: 'Meditate', seconds: 1.8, stay: true,
    body: [[0, 0, 0, 0, 0, 0], [0.7, 0, 0, 12, 0, 6], [1.45, 0, 0, 1, 0, 9], [1.8, 0, 0, 0, 0, 10]],
    left: [[0, ...L0], [0.7, 0.33, 1.02, 0.3], [1.45, 0.2, 0.92, 0.36], [1.8, 0.19, 0.875, 0.36]],
    right: [[0, ...R0], [0.7, -0.33, 1.02, 0.3], [1.45, -0.2, 0.92, 0.36], [1.8, -0.19, 0.875, 0.36]],
    elbow: [0.8, -0.6, -0.4], hands: [[[-0.15, -0.1, 1], [0, 1, 0.1]], [[0.15, -0.1, 1], [0, 1, 0.1]]],
    hold: [[0, 0], [1.4, 1]], shape: ['flat', 'flat'], sit: [[0, 0], [0.15, 0], [1.45, 1]],
  },
  {
    // both arms up and out, fists by the head, and squeezed twice
    id: 'flex', label: 'Flex', seconds: 3.1,
    body: [[0, 0, 0, 0, 0, 0], [0.35, -0.05, 0, 7, 0, 5], [0.8, 0, 0.01, -6, -7, -5], [1.25, -0.02, 0.01, -3, 0, -2], [1.65, 0, 0.01, -7, 8, -5], [2.2, 0, 0.01, -5, 6, -4], [2.8, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.35, 0.4, 1.02, 0.26], [0.8, 0.43, 1.63, 0.07], [1.25, 0.47, 1.57, 0.1], [1.65, 0.41, 1.65, 0.06], [2.2, 0.42, 1.64, 0.06], [2.55, 0.42, 1.1, 0.24], [2.95, ...L0]],
    right: [[0, ...R0], [0.35, -0.4, 1.02, 0.26], [0.8, -0.41, 1.65, 0.06], [1.25, -0.47, 1.57, 0.1], [1.65, -0.43, 1.63, 0.07], [2.2, -0.42, 1.64, 0.06], [2.55, -0.42, 1.1, 0.24], [2.95, ...R0]],
    elbow: [1, -0.25, 0], hands: [[[-0.35, 0.95, 0], [-0.95, -0.35, 0]], [[0.35, 0.95, 0], [0.95, -0.35, 0]]],
    hold: [[0, 0], [0.5, 0.2], [0.85, 1], [2.2, 1], [2.5, 0.25], [2.8, 0]], shape: ['fist', 'fist'],
  },
]

/** Each faction's own: the fifth place on the wheel. */
const OWN: Readonly<Record<FactionId, Emote>> = {
  flame: {
    // a fist drawn to the hip and driven up like a flame that catches
    id: 'kindle', label: 'Kindle', seconds: 2.7,
    body: [[0, 0, 0, 0, 0, 0], [0.45, -0.07, 0, 9, -14, 5], [0.8, 0.0, 0, -5, 12, -12], [1.8, 0, 0, -4, 10, -10], [2.45, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.45, 0.33, 1.13, 0.33], [0.8, 0.33, 1.06, 0.12], [1.8, 0.33, 1.05, 0.12], [2.5, ...L0]],
    right: [[0, ...R0], [0.45, -0.33, 1.03, 0.14], [0.8, -0.31, 1.84, 0.23], [1.8, -0.31, 1.83, 0.22], [2.1, -0.4, 1.3, 0.34], [2.55, ...R0]],
    elbow: [0.8, -0.55, -0.35], hands: [[[-0.1, 0.1, 1], [-0.9, 0.4, 0]], [[0.05, 1, 0.05], [0.3, 0, -1]]],
    hold: [[0, 0], [0.35, 0.2], [0.72, 1], [1.8, 1], [2.4, 0]], shape: ['fist', 'fist'],
  },
  tide: {
    // both open hands carried across like a wave that runs up a beach and draws back
    id: 'tidal-sweep', label: 'Tidal Sweep', seconds: 3.4,
    body: [[0, 0, 0, 0, 0, 0], [0.7, -0.05, 0, 3, 24, 0], [1.7, -0.06, 0, 4, -24, 0], [2.5, -0.03, 0, 2, 6, 3], [3.1, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.7, 0.36, 1.3, 0.4], [1.7, 0.17, 1.12, 0.46], [2.5, 0.22, 1.14, 0.42], [3.2, ...L0]],
    right: [[0, ...R0], [0.7, -0.17, 1.12, 0.46], [1.7, -0.36, 1.3, 0.4], [2.5, -0.22, 1.14, 0.42], [3.2, ...R0]],
    elbow: [0.8, -0.65, -0.1], hands: [[[0.15, 0.35, 1], [0, -1, 0.35]], [[-0.15, 0.35, 1], [0, -1, 0.35]]],
    hold: [[0, 0], [0.7, 1], [2.5, 1], [3.1, 0]], shape: ['flat', 'flat'],
  },
  stone: {
    // weight down, and the knuckles brought together twice before the chest
    id: 'bedrock', label: 'Bedrock', seconds: 2.9,
    body: [[0, 0, 0, 0, 0, 0], [0.45, -0.05, 0, -3, 0, -2], [0.72, -0.13, 0, 7, 0, 3], [1.05, -0.1, 0, 0, 0, 0], [1.32, -0.14, 0, 8, 0, 4], [2, -0.13, 0, 6, 0, 2], [2.6, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.45, 0.4, 1.2, 0.32], [0.72, 0.17, 1.22, 0.41], [1.05, 0.33, 1.23, 0.37], [1.32, 0.17, 1.22, 0.41], [2, 0.17, 1.22, 0.41], [2.3, 0.33, 1.06, 0.3], [2.75, ...L0]],
    right: [[0, ...R0], [0.45, -0.4, 1.2, 0.32], [0.72, -0.17, 1.22, 0.41], [1.05, -0.33, 1.23, 0.37], [1.32, -0.17, 1.22, 0.41], [2, -0.17, 1.22, 0.41], [2.3, -0.33, 1.06, 0.3], [2.75, ...R0]],
    elbow: [0.95, -0.4, 0], hands: [[[-1, 0, 0.1], [0, -1, 0]], [[1, 0, 0.1], [0, -1, 0]]],
    hold: [[0, 0], [0.35, 0.3], [0.68, 1], [2, 1], [2.6, 0]], shape: ['fist', 'fist'],
  },
  gale: {
    // the arms open wide, palms up, and the face lifts into the wind
    id: 'open-sky', label: 'Open Sky', seconds: 3.4,
    body: [[0, 0, 0, 0, 0, 0], [0.5, -0.04, 0, 6, 0, 6], [1.2, 0.0, 0.02, -8, 0, -15], [2.3, 0, 0.02, -9, 0, -17], [3.1, 0, 0, 0, 0, 0]],
    left: [[0, ...L0], [0.5, 0.25, 1.05, 0.38], [1.2, 0.6, 1.36, 0.19], [2.3, 0.6, 1.44, 0.17], [3.2, ...L0]],
    right: [[0, ...R0], [0.5, -0.25, 1.05, 0.38], [1.2, -0.6, 1.36, 0.19], [2.3, -0.6, 1.44, 0.17], [3.2, ...R0]],
    elbow: [0.55, -0.85, -0.1], hands: [[[0.9, 0.25, 0.4], [-0.2, 1, 0.1]], [[-0.9, 0.25, 0.4], [0.2, 1, 0.1]]],
    hold: [[0, 0], [0.6, 1], [2.3, 1], [3, 0]], shape: ['flat', 'flat'],
  },
}

/** The wheel's five, clockwise from the top. */
export const emotesOf = (faction: FactionId): readonly Emote[] => [...COMMON, OWN[faction]]
export const ALL_EMOTES: readonly Emote[] = [...COMMON, ...Object.values(OWN)]

// ---------------------------------------------------------------------------------------------- on a body

const RAD = Math.PI / 180
const LEG = 0.86
/** On the knees, sitting on the heels (the robe lies over the thighs as it is cut to): the hip joints' height, and per leg
 *  (left, right) the ankle's place, where the knee points, the way the toes and the instep look. */
const SEAT = {
  hip: 0.255,
  ankle: [[0.09, 0.07, -0.08], [-0.09, 0.07, -0.08]],
  knee: [[0.14, 0, 1], [-0.14, 0, 1]],
  toes: [[-0.15, -0.12, -1], [0.15, -0.12, -1]],
  instep: [[0, -1, 0.12], [0, -1, 0.12]],
} as const

type Way = (t: number) => number[]
interface Ways { body: Way; left: Way; right: Way; hold: Way; sit: Way | null }
const WAYS = new Map<EmoteId, Ways>()
for (const e of ALL_EMOTES) WAYS.set(e.id, { body: curve(...e.body), left: curve(...e.left), right: curve(...e.right), hold: curve(...e.hold), sit: e.sit ? curve(...e.sit) : null })

/** What is measured of a body once: the chest at rest, the hands' own axes, the feet's. */
interface Measured {
  chest: Float32Array
  turn: Float32Array
  /** left, right: fingers, then palm, in the hand's own space */
  hand: [Vec, Vec][]
  toe: Float32Array
}
const MEASURED = new WeakMap<RigRest, Measured>()
const unit = (x: number, y: number, z: number): Vec => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
const cross = (a: Vec, b: Vec): Vec => unit(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

function measure(rest: RigRest): Measured {
  let m = MEASURED.get(rest)
  if (m) return m
  const j = placeJoints(makeJoints(), restPose(makePose(), rest), rest, FINGER_START)
  const c = BONE.spine3
  const o = (name: string): Vec => {
    const at = boneIndex(name) * 3
    return [rest.offset[at], rest.offset[at + 1], rest.offset[at + 2]]
  }
  m = {
    chest: j.pos.slice(c * 3, c * 3 + 3),
    turn: j.turn.slice(c * 4, c * 4 + 4),
    hand: ['l', 'r'].map((s) => {
      const [f, i, p] = [o(`middle_01_${s}`), o(`index_01_${s}`), o(`pinky_01_${s}`)]
      const point = unit(...f)
      const palm = cross(point, [i[0] - p[0], i[1] - p[1], i[2] - p[2]])
      return [point, s === 'l' ? palm : [-palm[0], -palm[1], -palm[2]]]
    }),
    toe: Float32Array.from([...j.turn.slice(BONE.footL * 4, BONE.footL * 4 + 4), ...j.turn.slice(BONE.footR * 4, BONE.footR * 4 + 4)]),
  }
  MEASURED.set(rest, m)
  return m
}

const SEAT_FOOT = [0, 1].map((s) => {
  const [t, i] = [SEAT.toes[s], SEAT.instep[s]]
  return [unit(t[0], t[1], t[2]), unit(i[0], i[1], i[2])] as const
})

/** How far each joint of a finger, and of the thumb, folds for a closed fist (degrees). */
const CURL = [72, 98, 62] as const
const THUMB = [0, 34, 40] as const
const HANDS = new WeakMap<RigRest, Record<Shape, Float32Array>>()

/** The finger joints of each shape (4 numbers a bone, both hands, from FINGER_START on): flat as the hand was made, and
 *  closed about this very hand's own knuckles, whatever clips a fighter came with. */
export function fingersOf(rest: RigRest): Record<Shape, Float32Array> {
  let h = HANDS.get(rest)
  if (h) return h
  const flat = rest.turn.slice(FINGER_START * 4, CLOTH_START * 4)
  const fist = flat.slice()
  const { hand } = measure(rest)
  const a = new Float32Array(16)
  const turnOf = new Float32Array(4)
  for (let i = FINGER_START; i < CLOTH_START; i++) {
    const [, finger, joint, s] = /^(\w+?)_0(\d)_([lr])$/.exec(BONES[i])!
    const [point, palm] = hand[s === 'l' ? 0 : 1]
    let axis = cross(point, palm)
    if (finger === 'thumb') {
      // laid along the fingers and into the palm first (its first joint), then folded across them, toward the little finger
      const over = cross(palm, point)
      const side = s === 'l' ? over : unit(-over[0], -over[1], -over[2])
      const lie = unit(point[0] * 0.62 + palm[0] * 0.62 + side[0] * 0.3, point[1] * 0.62 + palm[1] * 0.62 + side[1] * 0.3, point[2] * 0.62 + palm[2] * 0.62 + side[2] * 0.3)
      const [first, next] = [boneIndex(`thumb_01_${s}`) * 4, boneIndex(`thumb_02_${s}`) * 3]
      quatTurn(a, 0, rest.turn, first, rest.offset[next], rest.offset[next + 1], rest.offset[next + 2])
      quatBetween(turnOf, 0, a[0], a[1], a[2], lie[0], lie[1], lie[2])
      if (joint === '1') {
        quatMul(fist, (i - FINGER_START) * 4, turnOf, 0, rest.turn, i * 4)
        continue
      }
      const fold = cross(lie, side)
      quatTurn(a, 0, [-turnOf[0], -turnOf[1], -turnOf[2], turnOf[3]], 0, fold[0], fold[1], fold[2])
      axis = [a[0], a[1], a[2]]
    }
    // from the hand's space into that of the bone it hangs on
    quatAxis(a, 4, 0, 1, 0, 0)
    for (let b = PARENT[i]; b >= FINGER_START; b = PARENT[b]) quatMul(a, 4, rest.turn, b * 4, a, 4)
    quatTurn(a, 0, [-a[4], -a[5], -a[6], a[7]], 0, axis[0], axis[1], axis[2])
    quatAxis(a, 8, a[0], a[1], a[2], (finger === 'thumb' ? THUMB : CURL)[Number(joint) - 1] * RAD)
    quatMul(fist, (i - FINGER_START) * 4, a, 8, rest.turn, i * 4)
  }
  h = { flat, fist }
  HANDS.set(rest, h)
  return h
}

const J = makeJoints()
const Q = new Float32Array(40)
const V = new Float32Array(9)
const FEET = new Float32Array(6)
const FEET_TURN = new Float32Array(8)

/** Q[at..] = the turn that takes `from`'s two directions to `to`'s (the first exactly, the second as near as it goes). */
function align(at: number, from: readonly [Vec, Vec], to: readonly [Vec, Vec]): void {
  const [a, b] = from
  const [c, d] = to
  quatBetween(Q, 0, a[0], a[1], a[2], c[0], c[1], c[2])
  quatTurn(V, 0, Q, 0, b[0], b[1], b[2])
  const [x, y, z] = unit(c[0], c[1], c[2])
  const s = V[0] * x + V[1] * y + V[2] * z
  const u = d[0] * x + d[1] * y + d[2] * z
  const p: Vec = [V[0] - x * s, V[1] - y * s, V[2] - z * s]
  const q: Vec = [d[0] - x * u, d[1] - y * u, d[2] - z * u]
  const n = p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
  const k = x * (p[1] * q[2] - p[2] * q[1]) + y * (p[2] * q[0] - p[0] * q[2]) + z * (p[0] * q[1] - p[1] * q[0])
  quatAxis(Q, 4, x, y, z, Math.atan2(k, n))
  quatMul(Q, at, Q, 4, Q, 0)
}

/** The share of a hand's roll that the forearm takes: a wrist does not twist, the two bones over it do. */
const FOREARM = 0.65

/** Turn hand `s` toward `want` (in the chest's space) by `k`; the forearm rolls along. */
function holdHand(p: Pose, rest: RigRest, m: Measured, s: 0 | 1, want: Hand, k: number): void {
  if (k <= 0) return
  const [fore, hand] = s ? [BONE.foreR, BONE.handR] : [BONE.foreL, BONE.handL]
  placeJoints(J, p, rest, FINGER_START)
  align(8, m.hand[s], [unit(...want[0]), unit(...want[1])])
  quatMul(Q, 8, Q, 24, Q, 8) // carried by the chest
  quatInvMul(Q, 8, J.turn, fore * 4, Q, 8) // in the forearm
  // the way from how the hand is held to that, the short way round
  const sign = p.rot[hand * 4] * Q[8] + p.rot[hand * 4 + 1] * Q[9] + p.rot[hand * 4 + 2] * Q[10] + p.rot[hand * 4 + 3] * Q[11] < 0 ? -1 : 1
  for (let i = 0; i < 4; i++) Q[8 + i] = mix(p.rot[hand * 4 + i], Q[8 + i] * sign, k)
  quatNormalize(Q, 8)
  // its roll about the forearm, counted from rest
  const [ax, ay, az] = unit(rest.offset[hand * 3], rest.offset[hand * 3 + 1], rest.offset[hand * 3 + 2])
  quatMulInv(Q, 12, Q, 8, rest.turn, hand * 4)
  let roll = 2 * Math.atan2(Q[12] * ax + Q[13] * ay + Q[14] * az, Q[15])
  if (roll > Math.PI) roll -= Math.PI * 2
  else if (roll < -Math.PI) roll += Math.PI * 2
  quatAxis(Q, 16, ax, ay, az, roll * FOREARM * k)
  quatMul(p.rot, fore * 4, p.rot, fore * 4, Q, 16)
  quatInvMul(p.rot, hand * 4, Q, 16, Q, 8)
  quatNormalize(p.rot, fore * 4)
  quatNormalize(p.rot, hand * 4)
}

/**
 * `o` = the emote at its second `t`, over the pose the hero has now (`base`, which breathes on). The boots stay where that
 * pose has them: hips and knees give, nothing slides.
 */
export function poseEmote(o: Pose, emote: Emote, t: number, base: Pose, rest: RigRest): Pose {
  const go = WAYS.get(emote.id)!
  const m = measure(rest)
  const k = rest.leg / LEG
  copyPose(o, base)
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    const b = LEG_BONES[s].foot
    for (let i = 0; i < 3; i++) FEET[s * 3 + i] = J.pos[b * 3 + i]
    quatCopy(FEET_TURN, s * 4, J.turn, b * 4)
  }
  const hip = J.pos[BONE.pelvis * 3 + 1]
  const [up, fwd, back, turn, nod] = go.body(t)
  const sit = go.sit ? clamp01(go.sit(t)[0]) : 0
  // (a quiet breath in the ones that stay)
  const air = emote.stay ? Math.sin(t * 1.5) * clamp01(t - 1) : 0
  o.hips[1] += (up * k + (SEAT.hip * k - hip) * sit) / rest.leg
  o.hips[2] += (fwd * k) / rest.leg
  turnBone(o, BONE.pelvis, 0, 1, 0, turn * 0.35 * RAD)
  turnBone(o, BONE.spine2, 0, 1, 0, turn * 0.65 * RAD)
  turnBone(o, BONE.neck, 0, 1, 0, -turn * 0.8 * RAD)
  turnBone(o, BONE.pelvis, 1, 0, 0, back * 0.4 * RAD)
  for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBone(o, b, 1, 0, 0, (back * 0.2 - air * 0.5) * RAD)
  turnBone(o, BONE.neck, 1, 0, 0, nod * 0.45 * RAD)
  turnBone(o, BONE.head, 1, 0, 0, nod * 0.55 * RAD)

  // the legs: to where the boots stand, or down on the knees
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    if (sit <= 0) {
      solveLeg(o, J, rest, s, FEET.subarray(s * 3, s * 3 + 3), null, FEET_TURN.subarray(s * 4, s * 4 + 4))
      continue
    }
    // one boot after the other, each lifted a little on its way
    const u = smooth(clamp01(s ? sit * 1.6 : sit * 1.6 - 0.6))
    const to = SEAT.ankle[s]
    const target = [mix(FEET[s * 3], to[0] * k, u), mix(FEET[s * 3 + 1], to[1] * k, u) + Math.sin(u * Math.PI) * 0.06 * k, mix(FEET[s * 3 + 2], to[2] * k, u)]
    // toes and instep of a foot at rest look ahead and up
    align(8, [[0, 0, 1], [0, 1, 0]], [SEAT_FOOT[s][0], SEAT_FOOT[s][1]])
    quatMul(Q, 8, Q, 8, m.toe, s * 4)
    const sign = FEET_TURN[s * 4] * Q[8] + FEET_TURN[s * 4 + 1] * Q[9] + FEET_TURN[s * 4 + 2] * Q[10] + FEET_TURN[s * 4 + 3] * Q[11] < 0 ? -1 : 1
    for (let i = 0; i < 4; i++) Q[12 + i] = mix(FEET_TURN[s * 4 + i], Q[8 + i] * sign, u)
    quatNormalize(Q, 12)
    const w = smooth(clamp01(sit * 1.4))
    const knee = SEAT.knee[s]
    solveLeg(o, J, rest, s, target, [knee[0] * w, knee[1] * w, mix(1, knee[2], w)], Q.subarray(12, 16))
  }

  // the arms, carried by the chest
  placeJoints(J, o, rest, FINGER_START)
  const c = BONE.spine3
  quatMulInv(Q, 24, J.turn, c * 4, m.turn, 0)
  const [cx, cy, cz] = [J.pos[c * 3], J.pos[c * 3 + 1], J.pos[c * 3 + 2]]
  const hold = clamp01(go.hold(t)[0])
  for (const s of [0, 1] as const) {
    // (one hand a hair behind the other: a body, not a machine)
    const [x, y, z] = (s ? go.right : go.left)(Math.max(0, t - s * 0.02))
    quatTurn(V, 0, Q, 24, x * k - m.chest[0], y * k - m.chest[1], z * k - m.chest[2])
    quatTurn(V, 3, Q, 24, (s ? -1 : 1) * emote.elbow[0], emote.elbow[1], emote.elbow[2])
    solveArm(o, J, s, [cx + V[0], cy + V[1], cz + V[2]], [V[3], V[4], V[5]])
    holdHand(o, rest, m, s, emote.hands[s], hold)
  }
  for (let i = 4; i < FINGER_START * 4; i += 4) quatNormalize(o.rot, i)
  return o
}
