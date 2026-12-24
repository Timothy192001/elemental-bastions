// The eight stances as tables of keys, and `poseFigure`, which puts one on a body: hands by two-bone arms with the
// elbows hanging low and bent, feet flat and wide on the ground, hips sunk between them, the eyes on the foe. The body's
// own fighting stance lies underneath, so every build of fighter stands in its own proportions. Pure.
//
// Space: x = the figure's left, y = up, z = the way it faces (m, for a leg of 0.86 m; all of it scales with the legs).

import { curve, setFoot, solveArm } from '../../game/motion-fallback.ts'
import { quatNormalize } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, MASK, type RigRest } from '../../game/motion-rig.ts'
import type { StyleId } from '../terms.ts'
import { STYLES } from '../terms.ts'
import type { StanceKind } from './machine.ts'

export type Key = readonly number[]
export interface Figure {
  /** what it is called */
  name: string
  /** [second, x, y, z] of each wrist */
  left: readonly Key[]
  right: readonly Key[]
  /** [second, hips up, hips forward (m), back bent forward, trunk turned to the left, head up (-) or down (degrees)] */
  body: readonly Key[]
  /** where the feet stand: to the left, ahead (m), pointing out (degrees); the left one first */
  feet: readonly [Key, Key]
  /** where the elbows go: out to their side, up, ahead */
  elbow: readonly [number, number, number]
  /** hands that close, and from when on (s) */
  fists?: readonly ['both' | 'right', number]
}

const FORWARD: Figure['feet'] = [[0.17, 0.33, 8], [-0.2, -0.33, -40]]
const CAT: Figure['feet'] = [[0.1, 0.27, 6], [-0.17, -0.2, -52]]
const HORSE: Figure['feet'] = [[0.4, 0.04, 26], [-0.4, 0.04, -26]]
const LIGHT: Figure['feet'] = [[0.11, 0.2, 8], [-0.15, -0.22, -44]]
const TALL: Figure['feet'] = [[0.17, 0.04, 12], [-0.17, -0.03, -14]]
const WIDE: Figure['feet'] = [[0.27, 0.05, 18], [-0.27, -0.03, -20]]

export const FIGURES: Record<StyleId, Record<StanceKind, Figure>> = {
  flame: {
    // both fists are drawn to the hips, cross before the chest as they catch, and part into a long forward stance
    intro: {
      name: 'Kindled Fists',
      left: [[0.0, 0.24, 1.0, 0.16], [0.42, 0.24, 1.02, 0.02], [0.72, -0.05, 1.3, 0.34], [1.0, 0.13, 1.2, 0.47], [1.5, 0.13, 1.21, 0.46]],
      right: [[0.0, -0.24, 1.0, 0.16], [0.42, -0.24, 1.02, 0.02], [0.72, 0.05, 1.24, 0.38], [1.0, -0.22, 1.05, 0.1], [1.5, -0.22, 1.06, 0.1]],
      body: [[0.0, -0.03, 0, 0, 0, 0], [0.42, -0.08, -0.03, -3, 0, 4], [0.72, -0.13, 0.02, 7, 10, 2], [1.0, -0.15, 0.05, 4, -24, 0], [1.5, -0.15, 0.05, 4, -24, 0]],
      feet: FORWARD, elbow: [0.42, -0.85, -0.3], fists: ['both', 0],
    },
    // one burning fist driven up over the head, the other closed at the hip
    victory: {
      name: 'Rising Ember',
      left: [[0.0, 0.2, 1.1, 0.3], [0.4, 0.2, 0.98, 0.16], [0.78, 0.25, 1.02, 0.03], [1.05, 0.25, 1.03, 0.03]],
      right: [[0.0, -0.2, 1.1, 0.3], [0.4, -0.22, 0.92, 0.1], [0.78, -0.24, 1.88, 0.2], [1.05, -0.24, 1.84, 0.18]],
      body: [[0.0, -0.05, 0, 3, 0, 0], [0.4, -0.13, 0, 10, -8, 6], [0.78, -0.02, 0, -6, 10, -12], [1.05, -0.03, 0, -4, 8, -9]],
      feet: WIDE, elbow: [0.6, -0.75, 0.1], fists: ['both', 0.2],
    },
  },
  tide: {
    // the hands go round each other like water in a bowl, the weight sinks onto the back leg
    intro: {
      name: 'Still Water',
      left: [[0.0, 0.2, 0.98, 0.3], [0.42, 0.34, 1.2, 0.24], [0.72, 0.12, 1.46, 0.36], [1.0, 0.09, 1.26, 0.46], [1.5, 0.09, 1.25, 0.46]],
      right: [[0.0, -0.2, 0.98, 0.3], [0.42, -0.06, 0.96, 0.36], [0.72, -0.3, 1.02, 0.24], [1.0, -0.12, 1.06, 0.27], [1.5, -0.12, 1.05, 0.28]],
      body: [[0.0, -0.03, 0, 0, 0, 0], [0.42, -0.07, -0.03, 2, 14, 0], [0.72, -0.1, -0.05, 1, -16, 0], [1.0, -0.13, -0.06, 1, -22, 0], [1.5, -0.13, -0.06, 1, -22, 0]],
      feet: CAT, elbow: [0.45, -0.88, -0.1],
    },
    // both arms draw one great circle overhead and settle, fist in palm, with a slow nod
    victory: {
      name: 'Closing Circle',
      left: [[0.0, 0.2, 1.0, 0.3], [0.4, 0.5, 1.3, 0.16], [0.7, 0.2, 1.78, 0.22], [1.05, 0.05, 1.24, 0.33]],
      right: [[0.0, -0.2, 1.0, 0.3], [0.4, -0.5, 1.3, 0.16], [0.7, -0.2, 1.78, 0.22], [1.05, -0.06, 1.23, 0.32]],
      body: [[0.0, -0.05, 0, 2, 0, 0], [0.4, -0.06, 0, -3, 0, -4], [0.7, -0.01, 0, -5, 0, -8], [1.05, -0.02, 0, 5, 0, 9]],
      feet: TALL, elbow: [0.72, -0.62, 0.05], fists: ['right', 0.75],
    },
  },
  stone: {
    // down into the horse stance; both arms lift as if the ground weighed on them, and the stones come up
    intro: {
      name: 'Rooted Mountain',
      left: [[0.0, 0.26, 0.98, 0.24], [0.42, 0.34, 0.66, 0.34], [0.95, 0.35, 1.14, 0.36], [1.2, 0.29, 0.98, 0.34], [1.5, 0.29, 0.98, 0.34]],
      right: [[0.0, -0.26, 0.98, 0.24], [0.42, -0.34, 0.66, 0.34], [0.95, -0.35, 1.14, 0.36], [1.2, -0.29, 0.98, 0.34], [1.5, -0.29, 0.98, 0.34]],
      body: [[0.0, -0.04, 0, 2, 0, 0], [0.42, -0.24, 0, 15, 0, -10], [0.95, -0.24, 0, 3, 0, 0], [1.2, -0.27, 0, 5, 0, -2], [1.5, -0.27, 0, 5, 0, -2]],
      feet: HORSE, elbow: [0.6, -0.72, -0.35], fists: ['both', 0.92],
    },
    // one stamp, and then nothing moves it: chest out, both fists on the hips
    victory: {
      name: 'Unmoved',
      left: [[0.0, 0.24, 1.05, 0.28], [0.4, 0.3, 1.3, 0.3], [0.66, 0.3, 0.92, 0.2], [1.05, 0.27, 0.93, 0.08]],
      right: [[0.0, -0.24, 1.05, 0.28], [0.4, -0.3, 1.3, 0.3], [0.66, -0.3, 0.92, 0.2], [1.05, -0.27, 0.93, 0.08]],
      body: [[0.0, -0.05, 0, 3, 0, 0], [0.4, -0.04, 0, -2, 0, -4], [0.66, -0.16, 0, 12, 0, 0], [1.05, 0.03, 0, -5, 0, -5]],
      feet: WIDE, elbow: [0.75, -0.4, -0.55], fists: ['both', 0.35],
    },
  },
  gale: {
    // a turn of the open hands, one high in front, one low behind: light, half side on, ready to be gone
    intro: {
      name: 'Listening Wind',
      left: [[0.0, 0.22, 1.0, 0.24], [0.42, -0.02, 1.12, 0.36], [0.72, 0.28, 1.5, 0.3], [1.0, 0.13, 1.4, 0.44], [1.5, 0.13, 1.41, 0.44]],
      right: [[0.0, -0.22, 1.0, 0.24], [0.42, -0.3, 1.36, 0.2], [0.72, -0.34, 1.12, 0.12], [1.0, -0.3, 1.0, -0.02], [1.5, -0.3, 1.01, -0.02]],
      body: [[0.0, -0.02, 0, 0, 0, 0], [0.42, -0.05, 0, 3, 20, 0], [0.72, -0.05, -0.02, -1, -22, 0], [1.0, -0.07, -0.02, 0, -32, 0], [1.5, -0.07, -0.02, 0, -32, 0]],
      feet: LIGHT, elbow: [0.42, -0.86, -0.25],
    },
    // the arms open wide and low and the wind goes out from them; the head lifts into it
    victory: {
      name: 'Open Sky',
      left: [[0.0, 0.2, 1.1, 0.3], [0.4, 0.03, 1.22, 0.32], [0.8, 0.52, 1.3, 0.12], [1.05, 0.5, 1.16, 0.1]],
      right: [[0.0, -0.2, 1.1, 0.3], [0.4, -0.03, 1.16, 0.34], [0.8, -0.52, 1.3, 0.12], [1.05, -0.5, 1.16, 0.1]],
      body: [[0.0, -0.04, 0, 2, 0, 0], [0.4, -0.08, 0, 8, 0, 6], [0.8, 0.0, 0, -7, 0, -13], [1.05, -0.01, 0, -5, 0, -10]],
      feet: TALL, elbow: [0.5, -0.8, -0.3],
    },
  },
}

const RAD = Math.PI / 180
const LEG = 0.86
type Way = (t: number) => number[]
const WAYS = new Map<Figure, { left: Way; right: Way; body: Way }>()
for (const s of STYLES) for (const f of Object.values(FIGURES[s])) WAYS.set(f, { left: curve(...f.left), right: curve(...f.right), body: curve(...f.body) })

const J = makeJoints()
const ARMS = makePose()

/** Which way the hips and the chest of the placed body point (radians, + = to its left). */
const way = (l: number, r: number): number => Math.atan2(-(J.pos[l * 3 + 2] - J.pos[r * 3 + 2]), J.pos[l * 3] - J.pos[r * 3])

/** `o` = this figure at its second `t`, over the body's own stance `base` (which may breathe on). */
export function poseFigure(o: Pose, figure: Figure, t: number, base: Pose, rest: RigRest): Pose {
  const go = WAYS.get(figure)!
  const k = rest.leg / LEG
  copyPose(o, base)
  const [low, fwd, back, turn, nod] = go.body(t)
  // (a breath, once it stands)
  const air = Math.sin(t * 2.6) * Math.min(1, t)
  placeJoints(J, o, rest, FINGER_START)
  const hips = way(BONE.thighL, BONE.thighR)
  const chest = way(BONE.armL, BONE.armR)
  // Carry the hips over the weighted leg in a staggered stance. A square
  // horse stance stays centred. The feet below still pivot about their marks.
  const [left, right] = figure.feet
  const stagger = left[1] - right[1]
  o.hips[0] = Math.abs(stagger) > 0.2 ? (left[0] - right[0]) * fwd / (stagger * LEG) : 0
  o.hips[1] += low / LEG + air * 0.003
  o.hips[2] = fwd / LEG
  // square to the foe first, whatever way the stance underneath stood; then the figure's own turn, hips before shoulders
  turnBone(o, BONE.pelvis, 0, 1, 0, -hips + turn * 0.45 * RAD)
  turnBone(o, BONE.spine2, 0, 1, 0, -(chest - hips) + turn * 0.55 * RAD)
  turnBone(o, BONE.neck, 0, 1, 0, -turn * 0.85 * RAD)
  turnBone(o, BONE.pelvis, 1, 0, 0, back * 0.2 * RAD)
  for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBone(o, b, 1, 0, 0, (back * 0.267 - air * 0.35) * RAD)
  turnBone(o, BONE.neck, 1, 0, 0, (nod - back * 0.7) * 0.45 * RAD)
  turnBone(o, BONE.head, 1, 0, 0, (nod - back * 0.7) * 0.55 * RAD)
  placeJoints(J, o, rest, FINGER_START)
  for (const s of [0, 1] as const) {
    const [x, z, out] = figure.feet[s]
    setFoot(o, J, rest, s, { x: x * k, z: z * k, yaw: out * RAD, up: 0, tip: 0 }, out * RAD * 1.1)
  }
  copyPose(ARMS, o)
  const [wide, tall, ahead] = figure.elbow
  for (const s of [0, 1] as const) {
    // (one hand a hair behind the other: a body, not a machine)
    const [hx, hy, hz] = (s ? go.right : go.left)(Math.max(0, t - s * 0.02))
    solveArm(ARMS, J, s, [hx * k, (hy + air * 0.006) * k, hz * k], [(s ? -1 : 1) * wide, tall, ahead])
  }
  mixPose(o, o, ARMS, 1, MASK.arms)
  for (let i = 4; i < o.rot.length; i += 4) quatNormalize(o.rot, i)
  return o
}
