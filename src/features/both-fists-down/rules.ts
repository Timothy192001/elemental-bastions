// How far a fighter folds over a blow with both fists into the ground (pure). README.md has the why.
import { ramp } from '../../game/motion-math.ts'
import { POUND_CLIP } from '../../game/pound-pose.ts'
import { SLAM_CLIP, SLAM_FRAME } from '../../game/seismic-slam-move.ts'

const DEG = Math.PI / 180

/** The frames of a clip, as seismic-slam-clip.ts counts them (30 a second, the first is 1). */
const at = (frame: number): number => (frame - 1) / 30

export interface Posture {
  /** the back (hips to neck, from upright; radians) goes as the clip has it up to the first, and nears the second at the most */
  readonly fold: readonly [number, number]
  /** the right knee goes to the ground: from when, down, until when, up again (s into the clip) */
  readonly kneel: readonly [number, number, number, number]
}

/** The clips the game makes itself (seismic-slam-clip.ts), and the posture each is held to. */
export const BLOWS: Readonly<Record<string, Posture>> = {
  // they rear up, and drop onto the knee with the fists
  [SLAM_CLIP]: { fold: [48 * DEG, 69 * DEG], kneel: [at(SLAM_FRAME.top + 2), at(SLAM_FRAME.land), at(SLAM_FRAME.hold), at(SLAM_FRAME.cancel + 2)] },
  // out of the air: the knee is down as the feet touch
  [POUND_CLIP]: { fold: [48 * DEG, 69 * DEG], kneel: [-1, 0, at(16), at(27)] },
}

export const LAY = {
  /** what each part of the back takes of the way up: pelvis, then the three of the spine */
  share: [0.4, 0.2, 0.2, 0.2],
  /** the face looks down as far as the clip has it up to the first, never past the second (radians); neck and head halve it */
  gaze: [2 * DEG, 14 * DEG],
  nod: 75 * DEG,
  /** all of it is there once the back has come up by this much (radians) */
  whole: 10 * DEG,
  /** kneeling, for a leg of `leg` m: the hips no lower than this and a fifth of where the clip has them (m), and so far forward */
  leg: 0.86,
  low: 0.33,
  give: 0.2,
  over: 0.12,
  /** ... and the wrists come down to this (m): the fists are on the ground */
  wrist: 0.13,
  /** ... the foot of that knee: to the right, behind (m), up on its toes (radians), lifted on the way there and back (m) */
  foot: [0.17, 0.78],
  toes: 58 * DEG,
  step: 0.05,
  /** the arm is never straighter than this (share of its length): a fist further out than that is set down nearer */
  reach: 0.985,
  /** the elbows, over the ground: out, up, back */
  elbow: [1, 0.35, -0.5],
} as const

/** How much of the kneeling there is `t` seconds into the clip (0..1). */
export function kneeling(t: number, [from, down, until, up]: Posture['kneel']): number {
  return t < until ? ramp(t, from, down) : 1 - ramp(t, until, up)
}

/** `x` as it is up to `from`, then ever slower toward `most`: no edge anywhere, for a pose that moves through it. */
export function soften(x: number, from: number, most: number): number {
  return x <= from ? x : from + (most - from) * (1 - Math.exp(-(x - from) / (most - from)))
}
