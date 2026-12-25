// What the winner and the loser do when a fight is over, as tables of keys. Pure numbers; `pose.ts` lays them on a body.
//
// Space: x = the fighter's left, y = up, z = the way they face (m, for a leg of 0.86 m; all of it scales with the legs).
// A figure whose hands are `carried` has them written as if the fighter stood upright, and the chest takes them along;
// otherwise they are where they are (on the ground, on a knee) while the back goes on breathing over them.
import type { FactionId } from '../../bases/core/index.ts'

export type Key = readonly number[]
/** one way to stand for each faction, however the fight went; the loser gets up from the ground or sinks from the feet */
export type Kind = 'victory' | 'rise' | 'sink'

/** One foot set down somewhere else. */
export interface Step {
  /** seconds */
  from: number
  to: number
  /** where: x, z, the way it points (degrees, + = to the left), the heel lifted (degrees) */
  x: number
  z: number
  yaw: number
  tip: number
  /** how high it is carried on the way (m) */
  lift: number
  /** where the knee points once it is there: left, up, ahead */
  knee: readonly [number, number, number]
}

export interface Figure {
  name: string
  /** seconds until the last key: from there on it is held, breathing */
  seconds: number
  /** seconds to come into it from however the body was */
  ease: number
  carried: boolean
  /** [second, x, height, z] of the pelvis */
  hips: readonly Key[]
  /** [second, pelvis tipped forward, back bent forward, trunk turned left, head down, head turned left] in degrees */
  trunk: readonly Key[]
  /** [second, x, y, z] of each wrist */
  left: readonly Key[]
  right: readonly Key[]
  /** [second, the fingers' way x y z, the palm's way x y z] of each hand */
  leftHand: readonly Key[]
  rightHand: readonly Key[]
  /** [second, left, right]: 0 = open hand, 1 = fist */
  fist: readonly Key[]
  /** where the elbows go: out, up, ahead */
  elbow: readonly [number, number, number]
  /** left foot, right foot */
  steps: readonly [readonly Step[], readonly Step[]]
  /** [second, size (degrees), breaths a second] */
  breath: readonly Key[]
  /** [second, share]: how much of the element shows */
  aura: readonly Key[]
}

const AHEAD = [0, 0, 1] as const

const step = (from: number, to: number, x: number, z: number, yaw: number, lift = 0.06, tip = 0, knee: Step['knee'] = AHEAD): Step => ({ from, to, x, z, yaw, tip, lift, knee })

const VICTORY: Readonly<Record<FactionId, Figure>> = {
  // A coil, the fist driven up like a flame that catches, and brought down into the open palm.
  flame: {
    name: 'Rising Ember', seconds: 3.2, ease: 0.42, carried: true,
    hips: [[0, 0, 0.84, 0], [0.5, -0.02, 0.77, -0.05], [0.92, 0.01, 0.89, 0.01], [1.75, 0.01, 0.885, 0.01], [2.4, 0, 0.87, -0.02], [3.2, 0, 0.885, -0.02]],
    trunk: [[0, 3, 4, 0, 0, 0], [0.5, 9, 10, -26, 8, 16], [0.92, -3, -7, 14, -14, -8], [1.75, -3, -6, 11, -11, -6], [2.4, 3, 5, 0, 8, 0], [2.75, 5, 7, 0, 13, 0], [3.2, 0, -1, 0, -2, 0]],
    left: [[0, 0.3, 1.05, 0.3], [0.5, 0.31, 1.16, 0.36], [0.92, 0.33, 1.06, 0.12], [1.75, 0.33, 1.06, 0.12], [2.1, 0.31, 1.1, 0.32], [2.5, 0.075, 1.22, 0.4], [3.2, 0.075, 1.225, 0.4]],
    right: [[0, -0.3, 1.05, 0.28], [0.5, -0.34, 1.02, 0.12], [0.75, -0.33, 1.42, 0.34], [0.92, -0.28, 1.84, 0.25], [1.75, -0.28, 1.83, 0.24], [2.1, -0.38, 1.36, 0.36], [2.5, -0.092, 1.305, 0.41], [3.2, -0.092, 1.31, 0.41]],
    leftHand: [[0, -0.2, 0.5, 0.9, -1, 0, 0], [0.5, -0.1, 0.5, 0.9, -1, 0, 0], [0.92, -0.1, 0.1, 1, -0.9, 0.4, 0], [1.75, -0.1, 0.1, 1, -0.9, 0.4, 0], [2.5, -0.2, 0.8, 0.55, -1, -0.25, 0]],
    rightHand: [[0, 0.1, 0.3, 1, 0.9, 0.4, 0], [0.5, 0.1, 0.1, 1, 0.9, 0.4, 0], [0.92, 0.05, 1, 0.05, 0.3, 0, -1], [1.75, 0.05, 1, 0.05, 0.3, 0, -1], [2.5, 1, 0.05, 0.12, 0, -1, 0]],
    fist: [[0, 0.5, 0.6], [0.4, 0.8, 1], [1.8, 0.8, 1], [2.3, 0, 1]],
    elbow: [0.9, -0.62, -0.18],
    steps: [[step(0.42, 0.72, 0.13, 0.13, 8)], [step(0.08, 0.42, -0.16, -0.2, -34)]],
    breath: [[0, 1.5, 0.45], [3.2, 1.3, 0.36]],
    aura: [[0, 0], [0.6, 0.35], [1, 1], [1.9, 0.9], [3.2, 0.6]],
  },
  // Both hands carried across and back like a wave on a beach, and stilled: one hand level, the other upright over it.
  tide: {
    name: 'Still Harbour', seconds: 3.5, ease: 0.46, carried: true,
    hips: [[0, 0, 0.84, 0], [0.7, 0.05, 0.8, 0], [1.55, -0.05, 0.795, 0], [2.3, 0, 0.83, 0], [3.5, 0, 0.895, 0]],
    trunk: [[0, 3, 4, 0, 0, 0], [0.7, 3, 4, 26, 2, -6], [1.55, 4, 5, -26, 2, 6], [2.3, 2, 3, 2, 4, 0], [2.9, 6, 9, 0, 14, 0], [3.5, 0, 0, 0, 1, 0]],
    left: [[0, 0.3, 1.05, 0.3], [0.7, 0.36, 1.32, 0.4], [1.55, 0.17, 1.12, 0.46], [2.3, 0.26, 1.2, 0.42], [2.9, 0.06, 1.24, 0.4], [3.5, 0.06, 1.25, 0.4]],
    right: [[0, -0.3, 1.05, 0.28], [0.7, -0.17, 1.12, 0.46], [1.55, -0.36, 1.32, 0.4], [2.3, -0.28, 1.08, 0.4], [2.9, -0.14, 1.04, 0.37], [3.5, -0.14, 1.04, 0.37]],
    leftHand: [[0, 0.1, 0.35, 1, -0.4, -1, 0.35], [0.7, 0.15, 0.35, 1, 0, -1, 0.35], [1.55, 0.15, 0.35, 1, 0, -1, 0.35], [2.3, 0, 0.7, 0.8, -0.6, -0.6, 0.4], [2.9, -0.08, 1, 0.22, -1, -0.05, 0]],
    rightHand: [[0, -0.1, 0.35, 1, 0.4, -1, 0.35], [0.7, -0.15, 0.35, 1, 0, -1, 0.35], [1.55, -0.15, 0.35, 1, 0, -1, 0.35], [2.3, 0.4, 0.1, 1, 0, -1, 0.2], [2.9, 1, 0, 0.35, 0, -1, 0]],
    fist: [[0, 0.3, 0.3], [0.5, 0, 0]],
    elbow: [0.82, -0.65, -0.08],
    steps: [[step(0.1, 0.45, 0.2, 0.04, 18)], [step(0.5, 0.85, -0.2, -0.02, -18, 0.05)]],
    breath: [[0, 1.4, 0.42], [3.5, 1.5, 0.26]],
    aura: [[0, 0], [0.7, 0.7], [1.55, 1], [2.9, 0.8], [3.5, 0.65]],
  },
  // Wide and low, the knuckles brought together like two stones, twice, and the fists held there.
  stone: {
    name: 'Standing Rock', seconds: 3.2, ease: 0.42, carried: true,
    hips: [[0, 0, 0.84, 0], [0.55, 0, 0.78, 0], [0.95, 0, 0.66, -0.01], [1.3, 0, 0.7, 0], [1.62, 0, 0.64, -0.01], [2.3, 0, 0.65, -0.01], [3.2, 0, 0.72, 0]],
    trunk: [[0, 3, 4, 0, 0, 0], [0.55, 0, -4, 0, -4, 0], [0.95, 5, 7, 0, 5, 0], [1.3, 1, 0, 0, 0, 0], [1.62, 6, 8, 0, 6, 0], [2.3, 5, 6, 0, 4, 0], [2.75, 7, 9, 0, 14, 0], [3.2, 1, 0, 0, -1, 0]],
    left: [[0, 0.3, 1.05, 0.3], [0.55, 0.42, 1.24, 0.3], [0.95, 0.17, 1.22, 0.41], [1.3, 0.33, 1.23, 0.37], [1.62, 0.17, 1.22, 0.41], [3.2, 0.17, 1.23, 0.41]],
    right: [[0, -0.3, 1.05, 0.28], [0.55, -0.42, 1.24, 0.3], [0.95, -0.17, 1.22, 0.41], [1.3, -0.33, 1.23, 0.37], [1.62, -0.17, 1.22, 0.41], [3.2, -0.17, 1.23, 0.41]],
    leftHand: [[0, -0.6, 0.2, 0.7, -0.4, -1, 0], [0.55, -0.8, 0.3, 0.5, 0, -1, 0], [0.95, -1, 0, 0.1, 0, -1, 0]],
    rightHand: [[0, 0.6, 0.2, 0.7, 0.4, -1, 0], [0.55, 0.8, 0.3, 0.5, 0, -1, 0], [0.95, 1, 0, 0.1, 0, -1, 0]],
    fist: [[0, 0.5, 0.5], [0.4, 1, 1]],
    elbow: [0.95, -0.4, 0],
    steps: [[step(0.08, 0.42, 0.3, 0.02, 30, 0.08)], [step(0.48, 0.86, -0.3, 0.02, -30, 0.1)]],
    breath: [[0, 1.4, 0.4], [3.2, 1.2, 0.28]],
    aura: [[0, 0], [0.85, 0.2], [1, 1], [3.2, 0.7]],
  },
  // A turn of the trunk with the arms flung wide to the sky, and one upright hand before the chest, the other trailing.
  gale: {
    name: 'Open Sky', seconds: 3.4, ease: 0.44, carried: true,
    hips: [[0, 0, 0.84, 0], [0.5, 0, 0.8, 0], [1.15, 0.01, 0.905, 0.03], [2, 0.01, 0.9, 0.03], [2.7, 0, 0.86, -0.02], [3.4, 0, 0.89, -0.02]],
    trunk: [[0, 3, 4, 0, 0, 0], [0.5, 6, 8, -24, 8, 10], [1.15, -4, -9, 16, -16, -6], [2, -4, -9, 8, -17, -4], [2.7, 3, 4, 10, 10, -8], [3.4, 0, -1, 10, -1, -8]],
    left: [[0, 0.3, 1.05, 0.3], [0.5, 0.14, 1.06, 0.42], [1.15, 0.58, 1.4, 0.2], [2, 0.57, 1.47, 0.18], [2.7, 0.47, 1.0, 0.1], [3.4, 0.47, 0.99, 0.06]],
    right: [[0, -0.3, 1.05, 0.28], [0.5, -0.24, 1.2, 0.42], [1.15, -0.58, 1.4, 0.2], [2, -0.57, 1.47, 0.18], [2.45, -0.36, 1.4, 0.36], [2.8, -0.05, 1.25, 0.4], [3.4, -0.05, 1.26, 0.4]],
    leftHand: [[0, 0, 0.3, 1, -0.6, -0.8, 0], [0.5, -0.5, 0.2, 1, 0, 1, 0.1], [1.15, 0.9, 0.25, 0.4, -0.2, 1, 0.1], [2, 0.9, 0.3, 0.4, -0.2, 1, 0.1], [2.7, 0.75, -0.55, 0.35, 0.1, 0.3, 1]],
    rightHand: [[0, 0, 0.3, 1, 0.6, -0.8, 0], [0.5, 0.5, 0.2, 1, 0, -1, 0.2], [1.15, -0.9, 0.25, 0.4, 0.2, 1, 0.1], [2, -0.9, 0.3, 0.4, 0.2, 1, 0.1], [2.8, 0.08, 1, 0.22, 1, -0.05, 0]],
    fist: [[0, 0.3, 0.3], [0.5, 0, 0]],
    elbow: [0.62, -0.8, -0.1],
    steps: [[step(0.5, 0.85, 0.11, 0.2, 6, 0.09)], [step(0.08, 0.42, -0.14, -0.14, -38)]],
    breath: [[0, 1.4, 0.44], [3.4, 1.5, 0.32]],
    aura: [[0, 0], [0.6, 0.4], [1.15, 1], [2.1, 1], [3.4, 0.65]],
  },
}

// ---- the loser: from the back, or from the feet, onto one knee; a hand on the ground, hard breaths; then the head comes up

/** the tucked foot under a kneeling body, and the one before it */
const TOES = [-0.1, -0.35, 1] as const

interface Knee {
  name: string
  /** pelvis height and place on the knee, spent and gathered */
  low: readonly [number, number]
  high: readonly [number, number]
  /** pelvis tipped, back bent, turned, head down, head turned: spent and gathered */
  spent: readonly [number, number, number, number, number]
  gathered: readonly [number, number, number, number, number]
  /** [x, y, z, fingers, palm] of the left and the right hand, spent and gathered */
  hands: readonly [HandAt, HandAt, HandAt, HandAt]
  fists: readonly [number, number, number, number]
  breaths: number
}
type HandAt = readonly [number, number, number, number, number, number, number, number, number]

const ON_KNEE: HandAt = [0.17, 0.6, 0.32, -0.35, -0.25, 1, 0, -1, -0.2]
/** ... and held by its side, while the back is bowed over it */
const BY_KNEE: HandAt = [0.27, 0.45, 0.33, -0.15, -0.6, 0.8, -1, -0.2, 0]
const KNEE: Readonly<Record<FactionId, Knee>> = {
  // a fist driven into the ground, and pushed off it again
  flame: {
    name: 'Embers Kept', low: [0.375, -0.16], high: [0.42, -0.07], spent: [46, 37, -6, -2, 0], gathered: [8, 14, 0, -6, 0],
    hands: [BY_KNEE, [-0.22, 0.13, 0.31, 0.1, -1, 0.15, 0.25, 0, -1], ON_KNEE, [-0.27, 0.56, 0.16, 0.25, -0.5, 1, 0.5, -0.8, 0]],
    fists: [0.4, 1, 0.5, 1], breaths: 0.72,
  },
  // both hands on the knee, the breath long, the head bowed to the better one
  tide: {
    name: 'Low Water', low: [0.38, -0.15], high: [0.425, -0.07], spent: [48, 38, 0, -2, 0], gathered: [7, 11, 0, 2, 0],
    hands: [BY_KNEE, [-0.22, 0.1, 0.29, 0.2, 0, 1, 0, -1, 0.1], [0.22, 0.62, 0.29, -0.6, -0.2, 1, 0, -1, -0.1], [0.03, 0.66, 0.31, 0.75, -0.1, 1, 0, -1, -0.1]],
    fists: [0.1, 0, 0.1, 0.1], breaths: 0.55,
  },
  // both fists on the ground like a boulder come to rest, and the back straightened over them
  stone: {
    name: 'Settled Stone', low: [0.375, -0.16], high: [0.42, -0.07], spent: [44, 36, 0, 4, 0], gathered: [6, 9, 0, -4, 0],
    hands: [[0.32, 0.13, 0.31, -0.1, -1, 0.1, -0.2, 0, -1], [-0.22, 0.13, 0.3, 0.1, -1, 0.1, 0.2, 0, -1], ON_KNEE, [-0.29, 0.54, 0.12, 0.2, -0.6, 1, 0.6, -0.7, 0]],
    fists: [1, 1, 1, 1], breaths: 0.5,
  },
  // open fingers on the ground to one side, light, and the face back into the wind
  gale: {
    name: 'Falling Leaf', low: [0.38, -0.15], high: [0.425, -0.07], spent: [48, 38, -14, -4, 6], gathered: [4, 8, -6, -9, 4],
    hands: [BY_KNEE, [-0.28, 0.1, 0.27, -0.25, -0.2, 1, 0, -1, 0], ON_KNEE, [-0.34, 0.52, 0.1, -0.1, -0.7, 0.7, 0.8, -0.5, 0.3]],
    fists: [0.2, 0, 0.2, 0.15], breaths: 0.64,
  },
}

function onKnee(k: Knee, lying: boolean): Figure {
  // seconds: down on the knee, the breaths taken, gathered again
  const [down, spent, up] = lying ? [1.5, 2.3, 3.3] : [1.05, 1.95, 2.95]
  const [l0, r0, l1, r1] = k.hands
  const hand = (sit: readonly Key[], a: HandAt, b: HandAt, from: number, to: number): Key[] =>
    [...sit.map((s) => [s[0], ...s.slice(1 + from, 1 + to)]), [down, ...a.slice(from, to)], [spent, ...a.slice(from, to)], [up, ...b.slice(from, to)]]
  // on the way: sitting up with one arm behind, or the arms falling as the knees give
  const sitL: Key[] = lying ? [[0, 0.32, 0.2, 0, 0, -0.3, 1, 0, -1, 0], [0.55, 0.3, 0.42, 0.3, -0.2, -0.3, 1, 0, -1, 0], [0.95, 0.24, 0.52, 0.36, -0.3, -0.25, 1, 0, -1, 0]] : [[0, 0.32, 0.88, 0.12, 0, -1, 0.4, -1, 0, 0], [0.5, 0.31, 0.72, 0.24, -0.1, -0.7, 0.8, -0.6, -0.7, 0]]
  const sitR: Key[] = lying ? [[0, -0.34, 0.14, -0.2, -0.3, 0, -1, 0, -1, 0], [0.55, -0.32, 0.1, -0.3, -0.5, 0, -0.8, 0, -1, 0], [0.95, -0.38, 0.12, -0.02, -0.9, 0, 0.3, 0, -1, 0]] : [[0, -0.32, 0.88, 0.12, 0, -1, 0.4, 1, 0, 0], [0.5, -0.33, 0.6, 0.26, 0.1, -0.8, 0.7, 0.6, -0.6, 0]]
  const [f0, f1, f2, f3] = k.fists
  return {
    name: k.name, seconds: up, ease: lying ? 0.8 : 0.4, carried: false,
    hips: [
      ...(lying ? [[0, 0, 0.17, -0.08], [0.6, 0, 0.16, -0.08], [1, 0.02, 0.32, -0.1]] : [[0, 0, 0.84, 0], [0.5, 0, 0.72, -0.05]]),
      [down, 0, k.low[0], k.low[1]], [spent, 0, k.low[0], k.low[1]], [up, 0, k.high[0], k.high[1]],
    ],
    trunk: [
      ...(lying ? [[0, -60, 8, 0, 0, 0], [0.6, -16, 30, -10, 20, 0], [1, 16, 34, -8, 22, 0]] : [[0, 4, 6, 0, 6, 0], [0.5, 14, 22, 0, 20, 0]]),
      [down, ...k.spent], [spent, ...k.spent], [up, ...k.gathered],
    ],
    left: hand(sitL, l0, l1, 0, 3), leftHand: hand(sitL, l0, l1, 3, 9),
    right: hand(sitR, r0, r1, 0, 3), rightHand: hand(sitR, r0, r1, 3, 9),
    fist: [[0, 0.3, 0.3], [down, f0, f1], [spent, f0, f1], [up, f2, f3]],
    elbow: [0.75, 0.05, -0.65],
    steps: lying
      ? [
          [step(0.1, 0.55, 0.15, 0.34, 8, 0.05, 0, [0.1, 0.9, 0.5])],
          [step(0.3, 0.7, -0.17, 0.36, -10, 0.03, 0, [-0.35, 0.9, 0.4]), step(0.85, 1.42, -0.13, -0.42, -4, 0.05, 62, TOES)],
        ]
      : [[step(0.5, 0.85, 0.15, 0.32, 8, 0.05)], [step(0.08, 0.5, -0.13, -0.42, -4, 0.06, 62, TOES)]],
    breath: [[0, 2, k.breaths], [down, 4.2, k.breaths], [spent, 3.6, k.breaths * 0.92], [up + 3, 1.8, k.breaths * 0.6]],
    aura: [[0, 0], [down, 0.4], [spent, 0.35], [up, 0.45]],
  }
}

const IDS: readonly FactionId[] = ['stone', 'tide', 'flame', 'gale']
const all = (make: (f: FactionId) => Figure): Record<FactionId, Figure> => Object.fromEntries(IDS.map((f) => [f, make(f)])) as Record<FactionId, Figure>

export const FIGURES: Readonly<Record<Kind, Readonly<Record<FactionId, Figure>>>> = {
  victory: VICTORY,
  rise: all((f) => onKnee(KNEE[f], true)),
  sink: all((f) => onKnee(KNEE[f], false)),
}
