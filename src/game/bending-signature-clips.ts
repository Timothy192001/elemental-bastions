// How the bodies do the signature moves: each one a table of keys (hands, hips, back, feet) posed on the body's own
// fighting stance, the way seismic-slam-clip.ts poses the slam. The frames are the move's own
// (bending-signature-moves.ts), so a hand arrives on the frame its effect goes off. An exported clip of the same name
// plays in its place. Pure; tested in bending-signature.test.ts, seen with tools/motion-lab/strip.ts (Sign_StoneJaws ...).
//
// Space: x = the figure's left, y = up, z = the way it faces (m; hips and hands scale with the legs).

import { SIGNATURES, SIGNATURE_IDS, type SignatureId } from './bending-signature-moves.ts'
import type { BendEl } from './bending-world.ts'
import { align, blankClip, FPS, putPose, type PoseClip } from './motion-clip.ts'
import { curve, footing, setFoot, solveArm, type Footing } from './motion-fallback.ts'
import { clamp01, mix, quatNormalize, ramp, smooth } from './motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, turnBone, type Pose } from './motion-pose.ts'
import { BONE, FINGER_START, MASK, type RigRest } from './motion-rig.ts'

const at = (frame: number): number => (frame - 1) / FPS
const RAD = Math.PI / 180
const LEG = 0.86

type Key = readonly number[]
interface Figure {
  /** [frame, x, y, z] of each wrist (m, for a leg of `LEG`); one list: the right hand mirrors the left */
  left: readonly Key[]
  right?: readonly Key[]
  /** [frame, hips up, hips forward (m), back bent forward, trunk turned to the left, head against the back (degrees), heels (degrees)] */
  body: readonly Key[]
  /** where the feet stand: to the left, ahead (m), pointing out (degrees); the left one first */
  feet: readonly [Key, Key]
  /** elbows: how far out, how far up or down */
  elbow?: readonly [number, number]
  fist?: boolean
}

const HORSE: Figure['feet'] = [[0.36, 0.06, 24], [-0.36, -0.04, -24]]
const BOW: Figure['feet'] = [[0.2, 0.36, 8], [-0.24, -0.34, -38]]
const NARROW: Figure['feet'] = [[0.2, 0.12, 12], [-0.2, -0.1, -20]]

// (the first and the last key of every list is the stance itself: they are put on by `pose`)
const FIGURE: Record<SignatureId, Figure> = {
  // two slabs taken by their edges, heaved up and out, held apart a breath, and clapped shut
  'stone-jaws': {
    feet: HORSE, fist: true,
    left: [[6, 0.16, 0.62, 0.38], [12, 0.46, 0.55, 0.26], [19, 0.74, 1.08, 0.22], [31, 0.78, 1.24, 0.12], [36, 0.09, 1.16, 0.5], [42, 0.09, 1.12, 0.5]],
    body: [[6, -0.2, -0.02, 24, 0, -12, 0], [12, -0.26, -0.03, 20, 0, -12, 0], [19, -0.2, 0, -4, 0, 2, 0], [31, -0.16, -0.02, -12, 0, 6, 0], [36, -0.3, 0.06, 16, 0, -10, 0], [42, -0.28, 0.05, 14, 0, -10, 0]],
  },
  // fingers under it, the legs lift, the weight hangs overhead, and the whole body throws
  'falling-mountain': {
    feet: BOW,
    left: [[6, 0.3, 0.36, 0.5], [15, 0.36, 0.42, 0.46], [23, 0.4, 1.3, 0.34], [29, 0.32, 1.86, 0.02], [35, 0.32, 1.84, -0.12], [40, 0.28, 1.56, 0.56], [45, 0.26, 0.86, 0.6]],
    body: [[6, -0.36, -0.04, 48, 0, -26, 0], [15, -0.38, -0.06, 46, 0, -28, 0], [23, -0.16, 0, 12, 0, -4, 0], [29, 0, 0, -14, 0, 8, 4], [35, -0.05, -0.1, -28, 0, 12, 4], [40, -0.1, 0.12, 16, 0, -8, 0], [45, -0.22, 0.16, 38, 0, -22, 0]],
  },
  // lifted slowly, pressed down into the earth, then drawn apart as it gives
  'magma-rift': {
    feet: HORSE,
    left: [[7, 0.22, 0.98, 0.36], [15, 0.3, 1.66, 0.28], [22, 0.27, 0.56, 0.48], [29, 0.27, 0.52, 0.48], [40, 0.62, 0.7, 0.28], [46, 0.6, 0.8, 0.28]],
    body: [[7, -0.1, 0, 4, 0, 0, 0], [15, 0.02, 0, -12, 0, 6, 12], [22, -0.34, 0.02, 32, 0, -18, 0], [29, -0.37, 0.02, 32, 0, -20, 0], [40, -0.28, 0, 12, 0, -10, 0], [46, -0.2, 0, 8, 0, -6, 0]],
  },
  // one unbroken wave of both arms: low to the right, round to the left, over the head, and cast
  'serpent-tide': {
    feet: BOW,
    left: [[6, -0.06, 0.84, 0.36], [13, 0.5, 0.82, 0.24], [21, 0.52, 1.5, 0.12], [29, 0.12, 1.86, 0.04], [34, 0.02, 1.72, -0.06], [38, 0.18, 1.36, 0.58], [45, 0.22, 0.94, 0.58]],
    right: [[6, -0.52, 0.72, 0.18], [13, 0.12, 0.86, 0.42], [21, 0.14, 1.72, 0.26], [29, -0.3, 1.86, 0.02], [34, -0.42, 1.6, -0.14], [38, -0.12, 1.24, 0.6], [45, -0.1, 0.8, 0.58]],
    body: [[6, -0.2, -0.04, 14, -24, -4, 0], [13, -0.24, 0, 12, 24, -4, 0], [21, -0.1, 0, -6, 18, 4, 0], [29, 0, -0.02, -18, -10, 10, 6], [34, -0.06, -0.1, -20, -22, 10, 2], [38, -0.16, 0.14, 12, 6, -8, 0], [45, -0.24, 0.16, 24, 8, -14, 0]],
  },
  // the cold gathered from both sides and lifted, held there while it grows, and torn down
  'hail-lances': {
    feet: NARROW, fist: true,
    left: [[6, 0.42, 0.66, 0.2], [13, 0.68, 1.34, 0.1], [19, 0.26, 1.88, 0.12], [33, 0.22, 1.92, 0.1], [40, 0.26, 0.92, 0.44], [44, 0.26, 0.86, 0.44]],
    body: [[6, -0.16, 0, 14, 0, -8, 0], [13, -0.04, 0, -8, 0, 8, 6], [19, 0.05, 0, -16, 0, 16, 18], [33, 0.05, 0, -18, 0, 18, 16], [40, -0.24, 0.05, 28, 0, -16, 0], [44, -0.24, 0.05, 26, 0, -16, 0]],
  },
  // stirring a lake with both arms, wider and lower each time round, and lifting it out
  maelstrom: {
    feet: HORSE,
    left: [[6, 0.34, 0.96, 0.32], [12, 0.02, 0.88, 0.5], [16, 0.36, 0.74, 0.36], [20, 0.56, 0.66, 0.24], [27, 0.12, 0.62, 0.52], [34, 0.54, 0.68, 0.22], [41, 0.34, 1.1, 0.4], [47, 0.3, 1.5, 0.3]],
    right: [[6, -0.2, 1.12, 0.44], [12, -0.52, 0.94, 0.2], [16, -0.26, 0.76, 0.46], [20, 0.02, 0.62, 0.54], [27, -0.54, 0.66, 0.2], [34, -0.06, 0.62, 0.54], [41, -0.34, 1.1, 0.4], [47, -0.3, 1.5, 0.3]],
    body: [[6, -0.12, 0, 8, 10, -4, 0], [12, -0.2, 0, 14, -20, -8, 0], [16, -0.26, 0, 20, 4, -12, 0], [20, -0.3, 0, 24, 24, -14, 0], [27, -0.32, 0, 24, -24, -14, 0], [34, -0.3, 0, 22, 22, -14, 0], [41, -0.16, 0, 4, 0, -2, 0], [47, -0.04, 0, -8, 0, 4, 6]],
  },
  // arms crossed over the heart, drawn to the hips, thrown out to both sides, and brought together at arm's length
  'twin-dragons': {
    feet: BOW,
    left: [[6, -0.12, 1.26, 0.32], [11, -0.14, 1.3, 0.3], [16, 0.3, 1.02, -0.02], [21, 0.5, 1.34, 0.44], [30, 0.6, 1.36, 0.32], [38, 0.12, 1.32, 0.58], [43, 0.12, 1.28, 0.58]],
    right: [[6, -0.1, 1.2, 0.38], [11, 0.14, 1.22, 0.36], [16, -0.3, 1.02, -0.02], [21, -0.5, 1.34, 0.44], [30, -0.6, 1.36, 0.32], [38, -0.12, 1.32, 0.58], [43, -0.12, 1.28, 0.58]],
    body: [[6, -0.1, -0.02, 10, -8, -6, 0], [11, -0.16, -0.05, 14, 0, -8, 0], [16, -0.2, -0.08, -8, 0, 4, 0], [21, -0.16, 0.12, 8, 0, -4, 0], [30, -0.14, 0.1, -4, 0, 2, 0], [38, -0.2, 0.16, 12, 0, -8, 0], [43, -0.18, 0.15, 10, 0, -8, 0]],
  },
  // a ball kneaded between the palms, one over the other, pressed small at the hip, and let go
  'ball-lightning': {
    feet: BOW,
    left: [[6, 0.12, 1.46, 0.34], [11, 0.3, 1.18, 0.34], [15, 0.08, 0.96, 0.38], [19, -0.1, 1.02, 0.24], [23, 0.12, 1.28, 0.6], [32, 0.16, 1.28, 0.58]],
    right: [[6, -0.08, 0.96, 0.36], [11, -0.28, 1.2, 0.32], [15, -0.1, 1.42, 0.3], [19, -0.3, 1.1, 0.06], [23, -0.1, 1.26, 0.6], [32, -0.14, 1.26, 0.58]],
    body: [[6, -0.1, 0, 2, 8, 0, 0], [11, -0.14, -0.02, 6, -6, -4, 0], [15, -0.16, -0.04, 4, -16, -2, 0], [19, -0.22, -0.1, 6, -34, -2, 0], [23, -0.16, 0.14, 10, 6, -6, 0], [32, -0.14, 0.12, 6, 4, -4, 0]],
  },
  // the arms drag a circle through the grass, close it, and wind it up over the head
  'fire-whirl': {
    feet: HORSE,
    left: [[7, 0.12, 0.72, 0.42], [14, 0.6, 0.74, 0.12], [22, 0.26, 0.7, 0.5], [30, 0.36, 1.3, 0.26], [37, -0.04, 1.8, 0.16], [44, 0.24, 1.84, 0.04]],
    right: [[7, -0.58, 0.9, -0.02], [14, 0.02, 0.62, 0.52], [22, -0.26, 0.7, 0.5], [30, -0.16, 1.42, 0.36], [37, -0.32, 1.84, 0.02], [44, 0.02, 1.88, 0.2]],
    body: [[7, -0.2, 0, 16, -30, -8, 0], [14, -0.3, 0, 26, 28, -14, 0], [22, -0.34, 0.03, 26, 0, -16, 0], [30, -0.16, 0, 2, 14, 2, 0], [37, 0, 0, -12, -16, 12, 10], [44, 0.03, 0, -14, 12, 14, 14]],
  },
  // hands high in the cloud, a hold, and all of it torn down to the grass
  downburst: {
    feet: HORSE,
    left: [[6, 0.34, 0.74, 0.3], [11, 0.5, 1.36, 0.2], [17, 0.3, 1.92, 0.04], [30, 0.36, 1.92, -0.04], [36, 0.28, 0.58, 0.48], [43, 0.32, 0.54, 0.46]],
    body: [[6, -0.18, 0, 14, 0, -8, 0], [11, -0.06, 0, -4, 0, 6, 4], [17, 0.06, 0, -18, 0, 18, 24], [30, 0.07, 0, -22, 0, 18, 26], [36, -0.38, 0.04, 38, 0, -22, 0], [43, -0.36, 0.04, 34, 0, -20, 0]],
  },
  // lifted on open palms, turned over between them like a globe, and flung
  'sky-prison': {
    feet: BOW,
    left: [[6, 0.26, 0.66, 0.4], [12, 0.3, 0.7, 0.46], [18, 0.32, 1.38, 0.46], [28, 0.12, 1.66, 0.4], [38, 0.34, 1.3, 0.38], [47, 0.14, 1.62, 0.36], [54, -0.16, 1.5, 0.22], [60, 0.5, 1.22, 0.42], [65, 0.62, 1.02, 0.16]],
    right: [[6, -0.26, 0.66, 0.4], [12, -0.3, 0.7, 0.46], [18, -0.32, 1.38, 0.46], [28, -0.16, 1.16, 0.48], [38, -0.1, 1.68, 0.38], [47, -0.24, 1.24, 0.42], [54, -0.54, 1.36, -0.06], [60, 0.16, 1.3, 0.56], [65, 0.4, 1.1, 0.42]],
    body: [[6, -0.18, 0, 16, 0, -10, 0], [12, -0.22, 0, 16, 0, -10, 0], [18, -0.06, 0.02, -6, 0, 8, 0], [28, -0.08, 0, -4, 10, 8, 0], [38, -0.08, 0, -4, -10, 8, 0], [47, -0.1, -0.02, -4, 6, 8, 0], [54, -0.16, -0.1, 0, -40, 4, 0], [60, -0.14, 0.14, 8, 34, -4, 0], [65, -0.16, 0.14, 12, 44, -6, 0]],
  },
  // the arms open as wide as they go, the chest with them, and shut
  thunderclap: {
    feet: BOW, elbow: [1, -0.15],
    left: [[5, 0.3, 1.22, 0.42], [10, 0.66, 1.32, 0.24], [19, 0.76, 1.38, -0.1], [26, 0.06, 1.32, 0.58], [34, 0.07, 1.3, 0.57]],
    body: [[5, -0.08, 0, 4, 0, 0, 0], [10, -0.1, -0.04, -6, 0, 4, 0], [19, -0.1, -0.12, -22, 0, 12, 0], [26, -0.2, 0.18, 18, 0, -12, 0], [34, -0.2, 0.17, 16, 0, -12, 0]],
  },
}

export interface SignatureClip {
  id: SignatureId
  name: string
  el: BendEl
  /** seconds in: the frame its main effect goes off */
  strike: number
}
export const SIGNATURE_CLIPS: readonly SignatureClip[] = SIGNATURE_IDS.map((id) => {
  const { plan, use, el } = SIGNATURES[id]
  return { id, name: plan.clip, el, strike: at(plan.marks.find(([m]) => m === use.main)![1]) }
})

const J = makeJoints()

/** A clip on this body. `stance` is the pose it starts from and comes back to, `fist` one whose hands are closed. */
export function makeSignatureClip(id: SignatureId, rest: RigRest, stance: Pose, fist: Pose): PoseClip {
  const F = FIGURE[id]
  const { clip, frames: end, cancel } = SIGNATURES[id].plan
  const first = F.body[0][0]
  const last = F.body[F.body.length - 1][0]
  const c = blankClip(clip, end, false)
  const k = rest.leg / LEG
  const p = makePose()
  const q = makePose()
  placeJoints(J, stance, rest, FINGER_START)
  const home: readonly Footing[] = [footing(J, rest, 0), footing(J, rest, 1)]
  const own = [BONE.handL, BONE.handR].map((b) => [J.pos[b * 3] / k, J.pos[b * 3 + 1] / k, J.pos[b * 3 + 2] / k])
  const keyed = (keys: readonly Key[], rest0: Key): ((t: number) => number[]) => curve([0, ...rest0], ...keys.map(([f, ...v]) => [at(f), ...v]), [at(end), ...rest0])
  const flip = (keys: readonly Key[]): Key[] => keys.map(([f, x, y, z]) => [f, -x, y, z])
  const hands = [keyed(F.left, own[0]), keyed(F.right ?? flip(F.left), own[1])]
  const body = keyed(F.body, [0, 0, 0, 0, 0, 0])
  const [wide, tall] = F.elbow ?? [0.8, -0.45]
  for (let f = 0; f < end; f++) {
    const t = f / FPS
    copyPose(p, stance)
    if (F.fist) mixPose(p, p, fist, ramp(t, 0, at(first)) * ramp(t, at(end), at(last)), MASK.fingers)
    const [low, fwd, back, turn, neck, heel] = body(t)
    // the stance's own turn to the side goes while the move lasts: its turns are its own
    const square = ramp(t, 0, at(first + 3)) * ramp(t, at(end), at(last))
    p.hips[1] += low / LEG
    p.hips[2] += fwd / LEG
    p.hips[0] *= 1 - square
    const side = twistOf(p, rest)
    turnBone(p, BONE.pelvis, 0, 1, 0, -side.hips * square + turn * 0.35 * RAD)
    turnBone(p, BONE.spine2, 0, 1, 0, -(side.chest - side.hips) * square + turn * 0.65 * RAD)
    turnBone(p, BONE.neck, 0, 1, 0, -turn * 0.6 * RAD) // (the eyes stay on the foe)
    turnBone(p, BONE.pelvis, 1, 0, 0, back * 0.28 * RAD)
    for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBone(p, b, 1, 0, 0, back * 0.24 * RAD)
    turnBone(p, BONE.neck, 1, 0, 0, neck * 0.45 * RAD)
    turnBone(p, BONE.head, 1, 0, 0, neck * 0.55 * RAD)
    placeJoints(J, p, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const go = clamp01((t - at(1.5 + s * 3)) / 0.17)
      const come = clamp01((t - at(cancel - 1 + s * 4)) / 0.18)
      const u = smooth(go) * (1 - smooth(come))
      const step = Math.max(Math.sin(Math.PI * go), Math.sin(Math.PI * come)) * 0.06 * k
      const h = home[s]
      const [x, z, out] = F.feet[s]
      const yaw = mix(h.yaw, out * RAD, u)
      const tip = Math.max(heel * RAD, h.tip * (1 - u))
      setFoot(p, J, rest, s, { x: mix(h.x, x * k, u), z: mix(h.z, z * k, u), yaw, up: h.up * (1 - u) + step + Math.max(0, tip) * 0.16 * u, tip }, yaw * 1.1)
    }
    // the arms are posed apart and laid over the stance's: no elbow snaps to its new side
    const arms = ramp(t, 0, at(first)) * ramp(t, at(end), at(last))
    copyPose(q, p)
    for (const s of [0, 1] as const) {
      // (one hand a hair behind the other: a body, not a machine)
      const [hx, hy, hz] = hands[s](Math.max(0, t - s * 0.012))
      solveArm(q, J, s, [hx * k, hy * k, hz * k], [(s ? -1 : 1) * wide, tall, hy > 1.5 ? 0.35 : -0.3])
    }
    mixPose(p, p, q, arms, MASK.armL)
    mixPose(p, p, q, arms, MASK.armR)
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
  }
  return align(c)
}

/** Which way the hips and the chest point (radians, + = to its left), read off the hip and shoulder joints. */
function twistOf(p: Pose, rest: RigRest): { hips: number; chest: number } {
  placeJoints(J, p, rest, FINGER_START)
  const way = (l: number, r: number): number => Math.atan2(-(J.pos[l * 3 + 2] - J.pos[r * 3 + 2]), J.pos[l * 3] - J.pos[r * 3])
  return { hips: way(BONE.thighL, BONE.thighR), chest: way(BONE.armL, BONE.armR) }
}
