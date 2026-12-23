// Seismic Slam, the earth bender's signature: they rear up like a gorilla, bring both fists straight down, and the
// ground splits open from where they land and runs at the foe. This file is the move as data (numbers and frames, no
// code that runs); what it does is in seismic-slam.ts, how the body does it in seismic-slam-clip.ts, how it looks in
// seismic-slam-visuals.ts. Pure: types are all it imports.

import type { BendMoveDef } from './bending-moves.ts'

export const SLAM_ID = 'seismic-slam'
/** The clip the game poses itself (seismic-slam-clip.ts). An exported clip of this name plays in its place. */
export const SLAM_CLIP = 'Seismic_Slam'

/** The frames of the clip (30 a second, frame 1 = the start): everything that tells the time of the move reads these. */
export const SLAM_FRAME = {
  /** the hands go up, the body rears back onto its toes */
  gather: 5,
  /** highest: both fists over the head */
  top: 14,
  /** both fists meet the ground */
  land: 21,
  /** the crouch over the fists is held until here */
  hold: 34,
  /** the feet are free again */
  cancel: 41,
  end: 52,
} as const

export const SLAM = {
  /** the blow itself: a ring round the spot where the fists land (m ahead), what a jump clears (m) */
  hit: { ahead: 0.95, r: 2.5, high: 1, damage: 20, knock: 9, launch: 3.6, breaks: 60 },
  /** the fissure that runs on from there: its front starts at `off` and goes `range` m at `speed` m/s; `half` is how far
   *  to either side it catches someone, `high` what a jump has to clear; a wall takes `breaks`, and what is left of the
   *  wave behind a broken one hits `through` as hard; it lies open for `live` s, then closes in `end` s */
  wave: { off: 1.5, speed: 17, range: 13.5, half: 0.95, high: 0.9, damage: 24, knock: 13, launch: 5.6, breaks: 62, through: 0.6, live: 1.5, end: 0.9 },
  /** a rumble every so many metres of the way, and how hard it shakes there (falling to `last` at the end) */
  rumble: { every: 2.4, shake: 0.42, last: 0.2 },
  /** camera shake where the fists land */
  shake: 1,
  /** for the opponent: where it likes to throw it from (m), how near and far at all, how fond of it it is */
  use: { hold: [3.5, 8.5], reach: [0.8, 12.5], like: 0.75, least: 0.42 },
} as const

export const SEISMIC_SLAM: BendMoveDef = {
  id: SLAM_ID,
  name: 'Seismic Slam',
  family: 'earth',
  code: 'E05',
  note: 'Rear up and bring both fists down: the ground splits open and runs at them.',
  cost: 26,
  cooldown: 6.5,
  // nothing light stops it once the fists are up
  armour: { from: 'gather', to: 'hammer' },
  plans: [
    {
      clip: SLAM_CLIP,
      frames: SLAM_FRAME.end,
      rate: 1.05,
      marks: [['gather', SLAM_FRAME.gather], ['hammer', SLAM_FRAME.land]],
      cancel: SLAM_FRAME.cancel,
      aim: SLAM_FRAME.land - 3,
      // the heaviest blow of the kit: it holds the world as long as a combo's finisher
      feel: { shake: 1, stop: 1.4 },
    },
  ],
  kata: { clip: 'Kata_LiftThrow', on: 'hammer' },
}
