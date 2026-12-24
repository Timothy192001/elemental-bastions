// What the body does in a karate-master's backflip and side flip, as plain numbers. Pure: no DOM, no three.js.
//
// A flip goes from a stand to a stand in four phases (`FlipPhase`):
//   coil    knees, hips and elbows give together, the arms swing down and back
//   launch  the hips open first, the arms are thrown up, the toes leave the ground last
//   rotate  off the ground: the knees are snapped in, the body goes round as a ball and opens to look for the ground
//   land    the balls of the feet, a deep soft crouch, up into a fighting guard
//
// Joints are given as joint angles and never as points in space, so an elbow or a knee cannot be asked to fold the wrong way.

export type FlipKind = 'backflip' | 'side-left' | 'side-right'
export const FLIP_KINDS: readonly FlipKind[] = ['backflip', 'side-left', 'side-right']

export type FlipPhase = 'coil' | 'launch' | 'rotate' | 'land'
export const FLIP_PHASES: readonly FlipPhase[] = ['coil', 'launch', 'rotate', 'land']

/** Degrees. raise: the upper arm swung ahead of hanging (90 ahead, 180 up, below 0 behind); out: away from the ribs;
 *  elbow: its bend; roll: the forearm folds in across the body instead of straight ahead. */
export type ArmKey = readonly [raise: number, out: number, elbow: number, roll: number]
/** Degrees. hip: the thigh swung ahead; out: to its side; knee: its bend; toe: the foot off the shin's line (60 flat, 25
 *  pointed); turn: the knee turned out. */
export type LegKey = readonly [hip: number, out: number, knee: number, toe: number, turn: number]

export interface FlipKey {
  phase: FlipPhase
  /** how far into that phase (0..1) */
  at: number
  /** the back (radians, all of it): bent forward (below 0 arched), over to the left, shoulders turned to the left */
  back: readonly [bend: number, lean: number, twist: number]
  /** the head on top of that (radians): down (below 0 = up and back), over to the left */
  head: readonly [nod: number, tip: number]
  armL: ArmKey
  armR: ArmKey
  legL: LegKey
  legR: LegKey
}

export interface FlipTiming {
  /** seconds of each phase */
  coil: number
  launch: number
  rotate: number
  land: number
  /** of the landing: until the knees are at their deepest, and until the last of the turn is out of the body (s) */
  absorb: number
  settle: number
  /** how far it carries (m) */
  reach: number
  /** the middle of the body over its height in the stand (m, for a leg of `LEG`): deepest in the coil, as the toes leave
   *  the ground, as the first foot is down, deepest in the landing */
  low: number
  off: number
  on: number
  deep: number
  /** seconds after the launch's end that each foot leaves, and after the rotation's end that it lands (left, right) */
  leaves: readonly [number, number]
  lands: readonly [number, number]
}

/** The leg (hip to ankle, m) all heights above are meant for; a rig scales them by its own. */
export const LEG = 0.86

/** The pull of the ground during a flip (m/s²): between the real one and the game's 26, for a height one believes. */
export const GRAVITY = 17

export const BACKFLIP_TIMING: FlipTiming = {
  coil: 0.25, launch: 0.16, rotate: 0.64, land: 0.62, absorb: 0.13, settle: 0.24, reach: 1.45,
  low: -0.2, off: 0.1, on: -0.03, deep: -0.27, leaves: [0, 0], lands: [0, 0.012],
}
export const SIDE_FLIP_TIMING: FlipTiming = {
  coil: 0.23, launch: 0.17, rotate: 0.62, land: 0.6, absorb: 0.14, settle: 0.24, reach: 1.35,
  low: -0.18, off: 0.09, on: -0.04, deep: -0.25, leaves: [-0.045, 0], lands: [0.05, 0],
}

/** What a joint is let do, whatever a key or a curve between keys asks for (degrees, least and most). */
export const JOINT_LIMITS = {
  raise: [-55, 172],
  out: [2, 85],
  /** never locked out, never folded onto itself */
  elbow: [20, 138],
  roll: [-15, 80],
  hip: [-18, 126],
  knee: [10, 134],
  toe: [15, 72],
} as const

/** Seconds by which a part trails the hips, so the turn runs out through the body to hands and feet. */
export const TRAIL = { chest: 0.014, arm: 0.018, forearm: 0.04, head: 0.02, shin: 0.014, foot: 0.03 } as const

const GUARD_L: ArmKey = [52, 14, 92, 38]
const GUARD_R: ArmKey = [36, 14, 108, 42]

export const BACKFLIP_KEYS: readonly FlipKey[] = [
  { phase: 'coil', at: 0, back: [0.14, 0, 0], head: [-0.04, 0], armL: GUARD_L, armR: GUARD_R, legL: [40, 8, 52, 60, 8], legR: [24, 9, 50, 56, 10] },
  { phase: 'coil', at: 0.5, back: [0.3, 0, 0], head: [-0.18, 0], armL: [2, 15, 50, 10], armR: [-4, 15, 54, 10], legL: [60, 9, 80, 62, 8], legR: [50, 9, 76, 60, 9] },
  // a quick sit, the arms past the hips, the eyes still ahead
  { phase: 'coil', at: 1, back: [0.42, 0, 0], head: [-0.32, 0], armL: [-40, 17, 34, 0], armR: [-42, 17, 36, 0], legL: [74, 10, 96, 64, 8], legR: [68, 10, 94, 62, 9] },
  { phase: 'launch', at: 0.5, back: [0.08, 0, 0], head: [-0.14, 0], armL: [62, 14, 40, 8], armR: [58, 14, 42, 8], legL: [34, 8, 50, 44, 7], legR: [30, 8, 48, 42, 7] },
  // the hips have led: one long bow from the toes to the hands, the head not thrown back
  { phase: 'launch', at: 1, back: [-0.26, 0, 0.02], head: [-0.06, 0], armL: [160, 12, 30, 10], armR: [156, 12, 32, 10], legL: [-6, 6, 18, 22, 6], legR: [-10, 6, 20, 20, 6] },
  { phase: 'rotate', at: 0.17, back: [0.16, 0, 0.03], head: [0.06, 0], armL: [84, 20, 60, 20], armR: [80, 20, 64, 20], legL: [70, 9, 84, 22, 8], legR: [60, 8, 78, 20, 7] },
  // the ball: the knees come to the chest, the hands take the shins
  { phase: 'rotate', at: 0.37, back: [0.82, 0, 0.02], head: [0.26, 0], armL: [-12, 24, 62, 26], armR: [-14, 24, 64, 26], legL: [122, 10, 128, 24, 9], legR: [117, 10, 124, 22, 8] },
  { phase: 'rotate', at: 0.55, back: [0.78, 0, 0], head: [0.12, 0], armL: [-8, 25, 62, 26], armR: [-10, 25, 64, 26], legL: [118, 10, 124, 26, 9], legR: [112, 10, 121, 24, 8] },
  // it opens: the eyes find the ground, the arms go out for balance
  { phase: 'rotate', at: 0.78, back: [0.28, 0, -0.03], head: [-0.36, 0], armL: [62, 46, 52, 22], armR: [56, 48, 56, 22], legL: [70, 10, 66, 38, 9], legR: [56, 10, 64, 34, 9] },
  { phase: 'rotate', at: 1, back: [0.2, 0, 0], head: [-0.24, 0], armL: [56, 44, 50, 22], armR: [50, 46, 54, 22], legL: [40, 9, 34, 52, 8], legR: [28, 9, 34, 48, 9] },
  { phase: 'land', at: 0.22, back: [0.5, 0, 0], head: [-0.34, 0], armL: [36, 36, 58, 24], armR: [28, 38, 62, 24], legL: [80, 11, 102, 64, 10], legR: [68, 11, 100, 62, 11] },
  { phase: 'land', at: 0.58, back: [0.3, 0, 0.06], head: [-0.16, 0], armL: [56, 18, 86, 36], armR: [34, 20, 102, 40], legL: [52, 10, 68, 62, 9], legR: [36, 10, 66, 60, 11] },
  { phase: 'land', at: 1, back: [0.16, 0, 0.04], head: [-0.05, 0], armL: GUARD_L, armR: GUARD_R, legL: [40, 8, 52, 60, 8], legR: [24, 9, 50, 56, 10] },
]

/** Over the left shoulder: the right leg pushes last and is down first. The flip to the right is this one mirrored. */
export const SIDE_LEFT_KEYS: readonly FlipKey[] = [
  { phase: 'coil', at: 0, back: [0.14, 0, 0], head: [-0.04, 0], armL: GUARD_L, armR: GUARD_R, legL: [40, 9, 52, 60, 10], legR: [24, 10, 50, 56, 10] },
  { phase: 'coil', at: 0.5, back: [0.26, -0.04, -0.08], head: [-0.12, 0.02], armL: [22, 10, 58, 34], armR: [2, 22, 56, 8], legL: [58, 11, 78, 62, 11], legR: [48, 12, 76, 60, 11] },
  // down over the right leg, the arms swung down that way
  { phase: 'coil', at: 1, back: [0.34, -0.08, -0.18], head: [-0.2, 0.05], armL: [6, 6, 40, 40], armR: [-30, 30, 34, 0], legL: [68, 13, 90, 62, 12], legR: [64, 14, 92, 62, 12] },
  { phase: 'launch', at: 0.5, back: [0.1, 0.18, 0.02], head: [-0.06, 0], armL: [56, 34, 46, 14], armR: [60, 24, 40, 14], legL: [54, 14, 74, 42, 13], legR: [30, 15, 48, 42, 11] },
  // the left hip and shoulder lead, the right arm is thrown over the head, the right leg pushes long
  { phase: 'launch', at: 1, back: [0.02, 0.42, 0.14], head: [0, -0.06], armL: [96, 50, 44, 18], armR: [158, 8, 32, 22], legL: [66, 15, 84, 28, 13], legR: [-6, 14, 20, 22, 10] },
  { phase: 'rotate', at: 0.17, back: [0.34, 0.34, 0.16], head: [0.12, 0], armL: [52, 32, 70, 28], armR: [92, 16, 60, 32], legL: [104, 14, 112, 24, 12], legR: [54, 13, 78, 20, 10] },
  { phase: 'rotate', at: 0.38, back: [0.74, 0.16, 0.12], head: [0.24, 0.02], armL: [-8, 22, 72, 30], armR: [-4, 22, 72, 32], legL: [120, 13, 127, 24, 11], legR: [114, 12, 123, 22, 10] },
  { phase: 'rotate', at: 0.54, back: [0.66, 0.02, 0.02], head: [0.1, 0], armL: [-2, 26, 70, 28], armR: [-6, 25, 70, 28], legL: [116, 14, 123, 26, 12], legR: [106, 13, 117, 26, 11] },
  { phase: 'rotate', at: 0.78, back: [0.24, -0.16, -0.08], head: [-0.16, 0.06], armL: [66, 56, 48, 18], armR: [48, 50, 54, 18], legL: [76, 17, 84, 36, 14], legR: [46, 12, 52, 38, 10] },
  { phase: 'rotate', at: 1, back: [0.16, -0.2, -0.08], head: [-0.12, 0.1], armL: [62, 58, 46, 18], armR: [44, 48, 52, 18], legL: [54, 16, 58, 46, 14], legR: [24, 10, 28, 52, 10] },
  { phase: 'land', at: 0.24, back: [0.42, -0.06, -0.02], head: [-0.24, 0.04], armL: [44, 42, 56, 22], armR: [26, 40, 62, 22], legL: [74, 13, 96, 62, 12], legR: [68, 12, 98, 62, 12] },
  { phase: 'land', at: 0.6, back: [0.26, 0, 0.05], head: [-0.12, 0], armL: [56, 18, 86, 36], armR: [34, 20, 102, 40], legL: [50, 10, 66, 62, 10], legR: [36, 10, 64, 60, 11] },
  { phase: 'land', at: 1, back: [0.16, 0, 0.04], head: [-0.05, 0], armL: GUARD_L, armR: GUARD_R, legL: [40, 9, 52, 60, 10], legR: [24, 10, 50, 56, 10] },
]

export const timingOf = (kind: FlipKind): FlipTiming => (kind === 'backflip' ? BACKFLIP_TIMING : SIDE_FLIP_TIMING)
