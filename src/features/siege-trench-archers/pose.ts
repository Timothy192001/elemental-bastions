// An archer of the trenches as a pose (pure): made over the element's own guard, so build, carriage and boots are the fighter's.
// Space: x = their left, y = up, z = where they shoot; metres for a leg of 0.86 m. The bow is in the left hand.
import { curve, solveArm } from '../../game/motion-fallback.ts'
import { quatCopy } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import { feetOf, lay } from '../siege-ranks-at-ease/poses.ts'
import { SHOT, TIMES } from './rules.ts'

/** The string's place behind the grip while nobody pulls. */
export const BRACE = 0.15

// hips up, back, trunk's turn to the left, nod
const BODY = curve(
  [0, -0.3, 27, -14, 8], [0.45, -0.31, 26, -16, 12], [0.8, -0.2, 16, -30, 2], [1.05, -0.07, 5, -44, -2], [1.45, -0.05, 1, -54, -3], [1.85, -0.05, -2, -60, -3],
  [2.45, -0.05, -2, -60, -3], [2.65, -0.05, 0, -57, -3], [2.9, -0.06, 2, -50, -2], [3.2, -0.12, 9, -36, 0], [3.5, -0.22, 18, -22, 4], [3.8, -0.3, 27, -14, 8],
)
// the grip (left, up, ahead), how steeply the arrow points up (degrees), how far the string is drawn
const BOW = curve(
  [0, 0.1, 0.82, 0.52, -16, 0], [0.45, 0.09, 0.86, 0.53, -12, 0], [0.8, 0.07, 1.14, 0.58, 0, 0.02], [1.05, 0.05, 1.38, 0.62, 8, 0.05], [1.45, 0.03, 1.46, 0.66, 13, 0.27],
  [1.85, 0.02, 1.47, 0.68, 14, 0.45], [2.45, 0.02, 1.475, 0.68, 14, 0.47], [2.65, 0.02, 1.46, 0.69, 13, 0.47], [2.9, 0.04, 1.4, 0.66, 9, 0.4], [3.2, 0.07, 1.2, 0.6, 0, 0.22], [3.5, 0.09, 0.98, 0.55, -10, 0.05], [3.8, 0.1, 0.82, 0.52, -16, 0],
)
/** What the string hand does once it has let go: on past the ear, down, and back to the string. */
const AFTER = curve([2.45, 0, 0, 0], [2.52, -0.03, 0.01, -0.08], [2.9, -0.08, -0.08, -0.06], [3.2, -0.08, -0.12, 0], [3.8, 0, 0, 0])

/** How high the shoulders are in the guard the numbers above were made for (Flame's): others stand lower or taller. */
const SHOULDERS = 1.307
/** Whoever stands lower rises on their knees by so much of it to shoot: the arrow has to go over the bags. */
const RISE = 0.8

const J = makeJoints()
/** (metres for a leg of 0.86 m) */
export function shouldersOf(guard: Pose, rest: RigRest): number {
  placeJoints(J, guard, rest, FINGER_START)
  return ((J.pos[BONE.armL * 3 + 1] + J.pos[BONE.armR * 3 + 1]) / 2) * (0.86 / rest.leg)
}
const RAD = Math.PI / 180

/** `guard`: how they stand; `fist`: closed fingers. */
export function archerPose(o: Pose, picture: number, guard: Pose, rest: RigRest, fist: Float32Array): Pose {
  const t = TIMES[picture]
  const [up, back, turn, nod] = BODY(t)
  const off = shouldersOf(guard, rest) - SHOULDERS
  const tall = off < 0 ? -off * RISE * Math.min(1, Math.max(0, (up + 0.3) / 0.23)) : 0
  lay(o, guard, { up: up + tall, back, turn, nod, look: 6 }, rest, feetOf(guard, rest))
  const k = rest.leg / 0.86
  const [x, high, z, pitch, draw] = BOW(t)
  const y = high + off + tall
  const far = BRACE + draw
  const past = t > SHOT.loose ? AFTER(t) : [0, 0, 0]
  const sin = Math.sin(pitch * RAD)
  const cos = Math.cos(pitch * RAD)
  // (wrists, not fists: a hand's length short of what they hold)
  placeJoints(J, o, rest, FINGER_START)
  solveArm(o, J, 0, [x * k, (y - 0.07 * sin) * k, (z - 0.08 * cos) * k], [0.75, -0.55, -0.1])
  solveArm(o, J, 1, [(x - 0.05 + past[0]) * k, (y - far * sin + past[1]) * k, (z - (far + 0.08) * cos + past[2]) * k], [-0.95, 0.12, -0.45])
  for (const b of [BONE.handL, BONE.handR]) quatCopy(o.rot, b * 4, rest.turn, b * 4)
  o.rot.set(fist, FINGER_START * 4)
  return o
}
