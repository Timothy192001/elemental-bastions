// The numbers of this feature, and what a frame's change means (pure: no page, no three.js). When a blow counts as blocked,
// parried or perfectly parried is the game's own (`src/game/guard.ts`); nothing here moves that window.
import type { FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (t: string | undefined): Tier => (t === 'low' || t === 'medium' ? t : 'high')

/** How a blow was met: on a guard held up, just in time, or in the very first moment of it. */
export const BLOCK = 0
export const PARRY = 1
export const PERFECT = 2
export type Grade = typeof BLOCK | typeof PARRY | typeof PERFECT

/** The order the shader knows the factions by. */
export const FACTIONS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

/** The ripple over the shield, by grade: seconds, rings that run out from the blow, and how bright. */
export const SHIELD = {
  life: [0.36, 0.5, 0.66],
  rings: [1, 2, 3],
  glow: [0.6, 1, 1.35],
  /** metres in front of the body, height of its middle over the feet */
  reach: 1.12,
  chest: 1.2,
  /** at most this many on screen at once; the oldest gives way */
  most: 6,
} as const

export interface SparkLook {
  /** thrown at (m/s), fall (m/s²), how the air slows it (1/s), half width (m), seconds of its way the streak covers */
  speed: number
  fall: number
  drag: number
  width: number
  streak: number
  life: number
  /** how far up it is thrown, as a share of its speed */
  up: number
}

export const SPARKS: Readonly<Record<FactionId, SparkLook>> = {
  flame: { speed: 8, fall: 9.8, drag: 3.2, width: 0.014, streak: 0.045, life: 0.55, up: 0.45 },
  tide: { speed: 7, fall: 9.8, drag: 2.4, width: 0.02, streak: 0.022, life: 0.5, up: 0.4 },
  stone: { speed: 5.5, fall: 14, drag: 1.4, width: 0.026, streak: 0.02, life: 0.5, up: 0.5 },
  gale: { speed: 11, fall: 0, drag: 5, width: 0.011, streak: 0.075, life: 0.4, up: 0.2 },
}
export const SPARK = {
  /** by grade, on High; `counter`: a blow landed inside the window */
  count: [5, 20, 34],
  counter: 16,
  most: 128,
  /** half as wide as this on the page a spark should be, to be seen on a phone (pixels) */
  seen: 1.4,
  share: { low: 0.5, medium: 0.75, high: 1 } as Readonly<Record<Tier, number>>,
} as const

export const sparksFor = (full: number, tier: Tier, load: number, calm: boolean): number =>
  Math.max(2, Math.round(full * SPARK.share[tier] * load * (calm ? 0.5 : 1)))

/**
 * The counter window: how long whoever struck into a parry stands open. After a fist the game staggers them itself
 * (0.75 s, 0.9 s perfect). Whoever THREW their element was let off: these are the seconds they get, less than for a fist,
 * and not again for `gap` seconds, so standing off and parrying is no way to hold somebody for good.
 */
export const COUNTER = {
  shot: [0, 0.55, 0.75],
  gap: 2.5,
  /** a stun of at least this (s) is a stagger already */
  open: 0.3,
  /** less health than this lost at once is a burn, not a blow (a match; the raid) */
  blow: 1.5,
  raidBlow: 28,
  /** `stillFoes` holds a foe this much longer than it is told */
  tail: 0.2,
} as const

/** Seconds a thrower is staggered for; 0: not at all. `stun`: what they have now, `since`: the last one given. */
export function shotStagger(grade: Grade, stun: number, since: number): number {
  return grade === BLOCK || stun >= COUNTER.open || since < COUNTER.gap ? 0 : COUNTER.shot[grade]
}

/** While no guard is struck, no window is open and nothing shows, the match itself is looked at only this often (s). */
export const IDLE = 0.25

/** How often guards were struck in a match so far. `bot*`: the foe's own. */
export interface Tally { struck: number; parried: number; botBlocks: number; botParries: number; auto: number }
export interface Met { mine: Grade | null; theirs: Grade | null }

/** What was met between two looks at the match, and by whom: the foe's are counted apart, the rest are the player's. */
export function metIn(was: Tally, now: Tally, perfectMine: boolean, perfectTheirs: boolean): Met {
  const parried = Math.max(0, now.parried - was.parried)
  const theirParries = Math.min(parried, Math.max(0, now.botParries - was.botParries))
  const theirBlocks = Math.max(0, now.botBlocks - was.botBlocks)
  const blocked = Math.max(0, now.struck - was.struck - parried)
  const grade = (parries: number, blocks: number, perfect: boolean): Grade | null => (parries > 0 ? (perfect ? PERFECT : PARRY) : blocks > 0 ? BLOCK : null)
  return {
    mine: grade(parried - theirParries, blocked - Math.min(blocked, theirBlocks) + Math.max(0, now.auto - was.auto), perfectMine),
    theirs: grade(theirParries, theirBlocks, perfectTheirs),
  }
}

export const RAID = {
  /** a blade that strikes the hero is this near (m) */
  near: 3.2,
  /** the stun of a parry comes in one leap (s); a perfect one is longer than this */
  leap: 0.3,
  perfect: 0.82,
  /** of a blade's blow, a guard lets less than this share through */
  through: 0.5,
  /** whoever is staggered by the hero's parry and shown at once */
  most: 4,
} as const

/** A blade came down on the hero in this frame: was it met? `lost`: the hero's health it cost, `full`: what it costs unguarded. */
export function raidMet(lost: number, full: number, stunned: number): Grade | null {
  if (lost < 1 && stunned > RAID.leap) return stunned > RAID.perfect ? PERFECT : PARRY
  return lost > 1 && lost < full * RAID.through ? BLOCK : null
}
