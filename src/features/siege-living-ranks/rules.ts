// The ranks that fill the field of an Attack siege: who of them is near enough to be drawn as a real soldier, what each of
// them carries, and how a pair of them trades blows. Pure. Metres and seconds.
import type { TroopRole } from '../../bases/army/roster/index.ts'

export type Quality = 'low' | 'medium' | 'high'

export const LIVING = {
  /** a soldier this near to the camera is a real one, by picture quality */
  reach: { low: 16, medium: 26, high: 34 } as Readonly<Record<Quality, number>>,
  /** and at most about so many at once: where they stand closer, the reach comes in until it fits */
  most: { low: 18, medium: 40, high: 60 } as Readonly<Record<Quality, number>>,
  /** never more than this many over `most` in one picture, while the reach is still coming in */
  over: 14,
  least: 9,
  /** metres further off before they are given back to the distance, so nobody flickers at the edge */
  keep: 1.5,
  /** only from here on in are they drawn with all their triangles and a shadow of their own */
  detail: 8,
  /** how fast the ranks march (siege-bf-crowd-soldiers) */
  march: 1.24,
} as const

/** The hero among them. */
export const HERO = {
  /** they make this much room */
  room: 0.95,
  /** an enemy this near turns to the hero; one who is fighting only when the hero is at their elbow */
  sees: 11,
  busy: 3.5,
  /** how quickly they do either (1/s) */
  quick: 6,
} as const

/** Seconds a fallen soldier lies before the ground has them (stage3.ts lets them sink from 3.8 s). */
export const GONE = 5.6

/** Their keys: above every follower's (followers.ts, siege-supply-wagons). */
export const KEY = 970_000

/** 0-1, always the same for the same two numbers. */
export function chance(a: number, b: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** What somebody of the ranks carries. In the front it is what a front is made of; bows stand behind the breastworks. */
export function roleOf(i: number, fight: boolean, trench: boolean): TroopRole {
  const c = chance(i, 11)
  if (trench) return c < 0.55 ? 'ranged' : 'vanguard'
  if (fight) return c < 0.45 ? 'shieldbearer' : c < 0.85 ? 'vanguard' : 'breacher'
  return c < 0.55 ? 'vanguard' : c < 0.85 ? 'shieldbearer' : c < 0.94 ? 'ranged' : 'breacher'
}

export const BOUT = {
  /** from one blow of somebody's to their next; the other's fall in between */
  every: 2.4,
  /** a blow takes this long (stage3.ts), and meets this far into it */
  time: 0.6,
  meets: 0.3,
  /** how many of the blows are struck at all, and how many of those get through */
  struck: 0.72,
  through: 0.4,
} as const

/**
 * One of two who fight. `io` goes in with `[2]` the time (s) and `[3]` 0-1, the same number for both of them; `second`: which
 * of the two is meant. It comes out with `[0]` the seconds into their own blow (-1: none) and `[1]` the seconds since one of the
 * other's got through (9: long ago). (Broken numbers handed over as arguments leave garbage behind, for each soldier each time.)
 */
export function bout(io: Float64Array, second: boolean): void {
  const seed = (io[3] * 1e6) | 0
  const mine = io[2] / BOUT.every + io[3] + (second ? 0.5 : 0)
  const other = mine + (second ? -0.5 : 0.5)
  const n = Math.floor(mine) | 0
  const m = Math.floor(other) | 0
  const t = (mine - n) * BOUT.every
  const s = (other - m) * BOUT.every - BOUT.meets
  const a = second ? 1 : 0
  io[0] = t < BOUT.time && chance(seed + a, n) < BOUT.struck ? t : -1
  io[1] = s >= 0 && chance(seed + 1 - a, m) < BOUT.struck * BOUT.through ? s : 9
}

/** Is somebody `dx`, `dz` from the hero within a blow of this reach? (`Stage3.blow`) */
export function met(dx: number, dz: number, yaw: number, reach: number, minDot: number): boolean {
  const d = Math.sqrt(dx * dx + dz * dz)
  return d - 0.4 <= reach && (d < 0.6 || (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= minDot)
}
