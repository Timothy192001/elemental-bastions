// What flies off a blow (pure: numbers only). Every piece is one of eight kinds, and each faction's blow throws two of them.
import type { FactionId } from '../../bases/core/index.ts'

/** the kinds' numbers are also what the shader tells them apart by (mesh.ts) */
export const SPARK = 0, ASH = 1, ICE = 2, DROP = 3, ROCK = 4, DUST = 5, LEAF = 6, STREAK = 7

type Range = readonly [number, number]

export interface Kind {
  /** share of the earth's pull it feels (dust is nearly carried by the air) */
  pull: number
  /** 1/s the air takes off its speed: `GRAVITY * pull / drag` is as fast as it can fall */
  drag: number
  /** share of the speed kept in a bounce, off the ground and along it */
  bounce: number
  grip: number
  /** m/s it leaves with, and how steeply (radians over the ground) */
  speed: Range
  steep: Range
  /** half its longest side (m), and its three half sides as shares of that */
  size: Range
  shape: readonly [number, number, number]
  /** seconds it lasts, and at most this long once it lies still */
  life: Range
  lies: number
  /** rad/s it tumbles, and rad/s its way curls round (the wind takes it along) */
  spin: number
  curl: number
  /** drawn along its way, longer the faster (m per m/s) */
  trail: number
}

export const GRAVITY = 9.81

export const KINDS: readonly Kind[] = [
  /* SPARK  */ { pull: 1, drag: 0.7, bounce: 0.45, grip: 0.7, speed: [2.5, 8], steep: [-0.2, 1], size: [0.006, 0.012], shape: [1, 1, 1], life: [0.35, 0.95], lies: 0.15, spin: 0, curl: 0, trail: 0.026 },
  /* ASH    */ { pull: 1, drag: 8, bounce: 0, grip: 0, speed: [2.5, 6], steep: [0.3, 1.4], size: [0.018, 0.045], shape: [1, 0.12, 0.7], life: [1.4, 2.6], lies: 0.9, spin: 7, curl: 1.5, trail: 0 },
  /* ICE    */ { pull: 1, drag: 0.15, bounce: 0.34, grip: 0.62, speed: [2, 5.5], steep: [0.1, 1.2], size: [0.035, 0.1], shape: [0.34, 1, 0.28], life: [1.1, 1.9], lies: 0.7, spin: 13, curl: 0, trail: 0 },
  /* DROP   */ { pull: 1, drag: 0.35, bounce: 0, grip: 0, speed: [2, 6], steep: [0.2, 1.3], size: [0.013, 0.03], shape: [1, 1, 1], life: [0.8, 1.3], lies: 0.35, spin: 0, curl: 0, trail: 0.006 },
  /* ROCK   */ { pull: 1, drag: 0.05, bounce: 0.38, grip: 0.68, speed: [1.8, 5], steep: [0.1, 1.2], size: [0.028, 0.095], shape: [1, 0.75, 0.85], life: [1.4, 2.4], lies: 1, spin: 11, curl: 0, trail: 0 },
  /* DUST   */ { pull: 0.03, drag: 3.2, bounce: 0, grip: 0.8, speed: [0.8, 2.6], steep: [-0.3, 0.7], size: [0.13, 0.26], shape: [1, 1, 1], life: [0.7, 1.3], lies: 9, spin: 0.6, curl: 0, trail: 0 },
  /* LEAF   */ { pull: 1, drag: 6, bounce: 0, grip: 0, speed: [4, 9], steep: [0.2, 1.3], size: [0.05, 0.085], shape: [1, 0.1, 0.55], life: [1.6, 2.8], lies: 0.9, spin: 6, curl: 5.5, trail: 0 },
  /* STREAK */ { pull: 0.1, drag: 3, bounce: 0.2, grip: 0.9, speed: [6, 11], steep: [-0.1, 0.5], size: [0.007, 0.012], shape: [1, 1, 1], life: [0.18, 0.36], lies: 0.1, spin: 0, curl: 7, trail: 0.045 },
]

/** What a full blow of each faction throws, and how many of each. (They are drawn in this order: chips over their dust.) */
export const BLOWS: Readonly<Record<FactionId, readonly (readonly [kind: number, count: number])[]>> = {
  flame: [[SPARK, 28], [ASH, 7]],
  tide: [[ICE, 10], [DROP, 14]],
  stone: [[DUST, 5], [ROCK, 16]],
  gale: [[LEAF, 10], [STREAK, 8]],
}

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The most pieces there are at once, and the share of a blow's that are thrown. */
export const POOL: Readonly<Record<Tier, number>> = { low: 96, medium: 192, high: 320 }
export const SHARE: Readonly<Record<Tier, number>> = { low: 0.45, medium: 0.75, high: 1 }

/** Half as wide as this (the page's pixels) a piece should be to be seen: sparks and torn air, drops, ash, chips and leaves. */
export const SEEN = { thread: 1.3, drop: 2.2, flake: 3, chip: 5 } as const

/** Whoever is driven back by a blow scrapes over the ground: dust off their feet, and a little of the element that did it. */
export const SKID = {
  /** a blow this hard (0-1) can do it, for so long after (s) */
  hard: 0.3,
  time: 0.5,
  /** m/s along the blow: slower is a step of their own */
  speed: 2.2,
  /** ... unless they are still reeling, a step back is their own from here on (s) */
  own: 0.2,
  /** a scrape each so many metres, at most so many a blow; m of a single look that are no slide but a new place */
  each: 0.28,
  most: 9,
  leap: 1.5,
} as const
/** What each faction's scrape has beside the dust. */
export const SCRAPES: Readonly<Record<FactionId, number>> = { flame: SPARK, tide: DROP, stone: ROCK, gale: STREAK }

export const HIT = {
  /** less health than this lost at once is a burn, not a blow: in a match, and by a raider on the road */
  duel: 1.5,
  raid: 5,
  /** this share of somebody's whole health is as hard as a blow is shown */
  hard: 0.2,
  /** how much of its pieces the lightest blow throws */
  least: 0.4,
  /** times as big the pieces of the lightest and of the hardest blow are */
  big: [0.85, 1.25],
  /** a blow lands this high on a body, and this far before its middle (m) */
  chest: 1.25,
  skin: 0.35,
  /** seconds between two looks at a match */
  every: 1 / 30,
  /** in a raid: blows shown a frame, how far from the hero they are still seen (m), seconds between two on one raider, and
   *  how much bigger the pieces are (the camera stands on the wall, not behind a shoulder) */
  most: 6,
  far: 60,
  again: 0.12,
  size: 1.45,
  /** the hero struck it, if they stand this near (m); else it came from the wall */
  near: 6.5,
} as const

/** 0-1: how hard a blow was that took `lost` of `whole`. */
export const hardness = (lost: number, whole: number): number => Math.min(1, Math.max(0, lost / Math.max(1, whole) / HIT.hard))

/** How many pieces of `count` are thrown by a blow so hard, with `share` of them allowed. At least one. */
export const pieces = (count: number, hard: number, share: number): number =>
  Math.max(1, Math.round(count * (HIT.least + (1 - HIT.least) * hard) * Math.min(1, Math.max(0, share))))
