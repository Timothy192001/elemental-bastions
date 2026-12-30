// How far a fighter folds over a skill that is driven into the ground with both hands. Pure: tests/ground-skill-posture.vitest.ts.
const DEG = Math.PI / 180

export interface Posture {
  /** the trunk (hips to neck, from upright; radians) goes as the clip has it up to the first, and nears the second at the most */
  readonly fold: readonly [number, number]
  /** the hips go down for it (m, at the most), so that the arms still reach */
  readonly sink: number
  /** ... and forward, the weight over the hands (m, at the most) */
  readonly over: number
}

/** The library's clips (`motion-roles.ts`) that fold past what a back does, and the posture each is held to. */
export const SKILLS: Readonly<Record<string, Posture>> = {
  // Stone's Mountain Spikes: both fists into the ground, twice, from a wide stance
  'stone.spikes': { fold: [30 * DEG, 57 * DEG], sink: 0.13, over: 0.22 },
  // Tide's Frost Nova: both palms onto the ground out of a deep crouch (the hips are at the knees already)
  'ice.nova': { fold: [28 * DEG, 48 * DEG], sink: 0, over: 0.06 },
}

export const LAY = {
  /** what each part of the trunk takes of the way back up: pelvis, then the three of the spine */
  share: [0.4, 0.2, 0.2, 0.2],
  /** the face looks down by as much as the clip has it up to the first, never past the second (radians), the neck and the head
   *  halving it; and that much is the most both give together */
  gaze: [2 * DEG, 14 * DEG],
  nod: 75 * DEG,
  /** the wrist of a hand that strikes the ground: held at its height wholly below the first (m), not at all from the second */
  fist: [0.3, 0.8],
  /** ... as far out as this much of the arm's length allows, and slower on the last of it, from the second share on */
  reach: 0.97,
  soft: 0.93,
  /** a hand further out than the arm goes is drawn in: slower from this share of the way on */
  room: 0.6,
  /** where the elbow points when the arm is all but straight: outward, up, ahead (shares of the upper arm). With less than half
   *  of this the forearms whip round it as the second blow lands (65 degrees in a tick; the clip's own most is 39) */
  elbow: [1.3, 0.26, -0.9],
  /** seconds (time constant) in which all this comes and goes with the clip */
  ease: 0.05,
} as const

/** `x` as it is up to `from`, then ever slower toward `most`: no edge anywhere, for a pose that moves through it. */
export function soften(x: number, from: number, most: number): number {
  return x <= from ? x : from + (most - from) * (1 - Math.exp(-(x - from) / (most - from)))
}
