// The numbers (pure): how each faction's fighters show a blow and time their fight, in the Duel, at the War Gate and on the
// walkable city's gate road. Damage is never raised here; harder foes only wait and show for less.
import type { FactionId } from '../../bases/core/index.ts'

/** What stands on the ground: the four factions' signs, and Stone's raised guard. */
export type SignShape = FactionId | 'guard'
export const SHAPES: Readonly<Record<SignShape, number>> = { tide: 0, stone: 1, flame: 2, gale: 3, guard: 4 }

/** (Plain, and apart from each other for the colour-blind too: the shape says it as well.) */
export const SIGN_COLOUR: Readonly<Record<FactionId, number>> = { tide: 0x46a8f0, stone: 0xd2a024, flame: 0xff6a22, gale: 0xc8fff0 }
export const SIGN_CUE = { tide: 'pull', stone: 'groan', flame: 'ignite', gale: 'blade' } as const

// ---- the Duel ----

export const DUEL_SIGN = {
  /** the sign under a duellist is this big (m): it says what comes and when, not where it will hit */
  radius: 2.2,
  half: { tide: 1.25, stone: Math.PI, flame: 0.6, gale: Math.PI } as Readonly<Record<FactionId, number>>,
  /** a run of blows is shown once, at its first; so is a blow shown at least `least` s ahead after this long without one (s) */
  fresh: 0.9,
  least: 0.25,
  /** no sign stands longer (s) */
  most: 1.6,
  /** a sign's sound is this loud, and at most this often (s) */
  loud: 0.4,
  every: 0.7,
} as const

export interface Footing {
  /** of the foe's rest after an attack, how much it spends at its element's distance */
  apart: number
  /** the most it goes on waiting for the player's flank (s) */
  flank: number
}
/** Tide gives ground and comes round the other way each time, Stone hardly steps back, Flame is on you again, Gale circles. */
export const FOOTING: Readonly<Record<FactionId, Footing>> = {
  tide: { apart: 0.7, flank: 0 },
  stone: { apart: 0.35, flank: 0 },
  flame: { apart: 0.25, flank: 0 },
  gale: { apart: 0.8, flank: 0.6 },
}
/** The game's fighters stand off while their next blow is more than 0.55 s away (`bot-react.ts`). */
export const APART = 0.6

// ---- the enemy hero at the War Gate ----

export interface HeroRhythm {
  /** it walks round the player at this distance (m), at this share of its walk, for this long (s) */
  stand: number
  round: number
  measure: readonly [number, number]
  /** it begins to draw back this near (m), and shows it this long (s) */
  from: number
  wind: number
  /** seconds from one blow of the attack to the next; none: a single one */
  next: readonly number[]
  /** ground each blow covers: how far (m) and how wide to each side (rad) */
  reach: number
  half: number
  /** each blow, times `CHAMPION.damage`; how far it throws */
  power: number
  knock: number
  /** metres it rushes as it strikes */
  dash: number
  /** seconds it stands open afterwards */
  open: number
  /** walks at this many times the usual pace */
  speed: number
  /** blows do not break its wind-up */
  firm?: boolean
  /** what its raised guard lets through from the front while it measures */
  guard?: number
  /** it springs back this hard once it has struck */
  back?: number
}

export const HERO_RHYTHM: Readonly<Record<FactionId, HeroRhythm>> = {
  // two wide sweeps, one from each side: step out of the first and you are in the second's way
  tide: { stand: 3.6, round: 0.45, measure: [1, 1.4], from: 2.7, wind: 0.6, next: [0.6], reach: 3.3, half: 1.75, power: 1.3, knock: 5, dash: 0, open: 0.8, speed: 1 },
  // behind its guard, then one slam all round, long in coming, that nothing stops
  stone: { stand: 2.9, round: 0.18, measure: [1.1, 1.5], from: 2.5, wind: 0.95, next: [], reach: 3.5, half: Math.PI, power: 3, knock: 10, dash: 0, open: 1.3, speed: 0.92, firm: true, guard: 0.5 },
  // a short fuse, a rush in a narrow line, three quick blows, and then it is out of breath
  flame: { stand: 4.4, round: 0.35, measure: [0.5, 0.8], from: 4.9, wind: 0.5, next: [0.32, 0.32], reach: 2.7, half: 0.45, power: 0.8, knock: 3, dash: 3, open: 1.25, speed: 1.12 },
  // round to the side of you, one hard gust, and away
  gale: { stand: 3.7, round: 0.95, measure: [0.9, 1.3], from: 2.6, wind: 0.52, next: [], reach: 3.1, half: 1.05, power: 1.8, knock: 13, dash: 0, open: 0.65, speed: 1.15, back: 11 },
}

export const HERO = {
  /** a new fight, and one taken up again after this long (s), begins with this much quiet (s) */
  grace: 0.8,
  away: 3,
  /** from this share of a wind-up on it turns no further: what is on the ground then is what is struck */
  lock: 0.55,
  /** the rush takes this long (s) */
  rush: 0.2,
  /** no blow is shown for less (s), however good they are */
  leastWind: 0.46,
  leastNext: 0.28,
  /** a wind-up that was broken: it stands this long (s) */
  broken: 0.6,
  /** the player's own girth (m) */
  body: 0.35,
} as const

/** Times of the enemy hero by the trophies of whoever sent it: a third longer for a newcomer, a sixth shorter at the top. */
export function pace(trophies: number): number {
  const k = Math.min(1, Math.max(0, trophies / 2600))
  return 1.32 - 0.47 * k
}

/** Seconds a blow of its attack is shown: the first (0), or one that follows. */
export function shownFor(r: HeroRhythm, i: number, k: number): number {
  return i === 0 ? Math.max(HERO.leastWind, r.wind * k) : Math.max(HERO.leastNext, r.next[i - 1] * Math.min(1, k))
}

/** The angle (rad, 0 straight ahead, to either side) under which (x, z) is seen by somebody at (ox, oz) who faces `yaw`. */
export function offFront(ox: number, oz: number, yaw: number, x: number, z: number): number {
  const a = Math.atan2(x - ox, z - oz) - yaw
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
}

/** Is (x, z) on the ground a blow covers? */
export function covered(ox: number, oz: number, yaw: number, reach: number, half: number, x: number, z: number): boolean {
  const dx = x - ox
  const dz = z - oz
  const d2 = dx * dx + dz * dz
  const far = reach + HERO.body
  if (d2 > far * far) return false
  return half >= Math.PI || d2 < 0.8 || offFront(ox, oz, yaw, x, z) <= half + HERO.body / Math.max(1, Math.sqrt(d2))
}

// ---- the raiders on the gate road ----

export interface RaiderRhythm {
  /** a blade's blow at the hero is shown this long (s) */
  wind: number
  /** a second one follows it, shown this long; 0: none */
  again: number
  /** seconds until its next */
  wait: number
  /** it springs back this fast (m/s) */
  back: number
  half: number
}
export const RAIDER_RHYTHM: Readonly<Record<FactionId, RaiderRhythm>> = {
  stone: { wind: 0.75, again: 0, wait: 1.5, back: 0, half: Math.PI },
  tide: { wind: 0.52, again: 0, wait: 0.95, back: 0, half: 1.25 },
  flame: { wind: 0.42, again: 0.3, wait: 1.9, back: 0, half: 0.55 },
  gale: { wind: 0.46, again: 0, wait: 1.15, back: 7, half: 1.05 },
}
export const RAID_TURNS = {
  /** by the wave: how long they show a blow against the table, and how many draw back at the hero at once */
  shown: [1.15, 1, 0.92, 0.86, 0.8],
  most: [2, 3, 3, 4, 4],
  /** whoever has no turn looks again after this long (s) */
  look: 0.3,
  /** a blow struck at nothing costs it this much more (s); one broken off, this long */
  missed: 0.4,
  broken: 1,
  least: 0.28,
  /** a blow lands if the hero is this near (m): a blade's reach, and their girth */
  reach: 2.05,
} as const
export const ofWave = (list: readonly number[], wave: number): number => list[Math.min(list.length, Math.max(1, wave)) - 1]
