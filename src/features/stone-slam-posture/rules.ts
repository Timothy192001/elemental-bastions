// How far a fighter folds over a blow that is driven into the ground. Pure: tests/stone-slam-posture.vitest.ts.
const DEG = Math.PI / 180

export const SLAM = {
  /** the library's clip that ends in the ground (`motion-roles.ts`): Stone's heavy, the ender of the chain and the ground wave */
  role: 'earth.fissure',
  /** the trunk (hips to neck, from upright; radians) goes as the clip has it up to the first, and nears the second at the most */
  fold: [32 * DEG, 54 * DEG],
  /** what each part of the trunk takes of the way back up: pelvis, then the three of the spine */
  share: [0.4, 0.2, 0.2, 0.2],
  /** the face looks down by as much as the clip has it up to the first, never past the second (radians), the neck and the head
   *  halving it; and that much is the most both give together */
  gaze: [2 * DEG, 14 * DEG],
  nod: 75 * DEG,
  /** the hips go down for it (m, at the most), so that the arm still reaches */
  sink: 0.075,
  /** ... and the shoulder over it drops: radians for every metre the arm falls short, at the most */
  shoulder: [5.5, 0.45],
  /** the wrist of a hand that strikes the ground: held at its height wholly below the first (m), not at all from the second */
  fist: [0.15, 0.8],
  /** a hand that does not stays by the hip, this much higher than the clip has it (m) */
  spare: 0.06,
  /** ... as far out as this much of the arm's length allows */
  reach: 0.97,
  /** ... and slower on the last of it, from this share on */
  soft: 0.93,
  /** where its elbow points when it is all but straight: outward, up, ahead (shares of the upper arm) */
  elbow: [0.5, 0.1, -0.35],
  /** ... so many times as surely for the hand at the hip: the clip whips that elbow round */
  steady: 2.6,
  /** seconds (time constant) in which all this comes and goes with the clip */
  ease: 0.05,
} as const

/** `x` as it is up to `from`, then ever slower toward `most`: no edge anywhere, for a pose that moves through it. */
export function soften(x: number, from: number, most: number): number {
  return x <= from ? x : from + (most - from) * (1 - Math.exp(-(x - from) / (most - from)))
}
