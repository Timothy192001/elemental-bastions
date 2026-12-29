// The shots of a base siege's ranged soldiers, as they are seen. Pure: every number is here.
import type { FactionId } from '../../bases/core/index.ts'

export interface Look {
  /** the head: half as thick, half as long (m) */
  thick: number
  long: number
  /** the tail behind it, dim: the same */
  wide: number
  tail: number
  /** bits that fly where it lands */
  bits: number
}

export const SHOTS = {
  /** m/s of a shot that nobody could see before: quick, for its blow is dealt as it is thrown */
  speed: 68,
  /** seconds in the air: never so few that it is one picture */
  least: 0.1,
  /** how high it leaves the hand and where it meets a body, a wall and a turret (m) */
  hand: 1.4,
  body: 1.15,
  wall: 2.4,
  turret: 0,
  /** a shot at the player's hero is this much bigger, and leaves a trail */
  hero: 1.35,
  /** trail bits a second behind it */
  trail: 60,
  /** how much white is in a head, and how bright a tail is */
  white: 0.55,
  dim: 0.3,
  /** the arc over the straight way (siege-world.ts has the same) */
  arc: 0.9,
  /** most shots kept between two pictures, and most that burst in one */
  kept: 32,
  bursts: 5,
} as const

export const LOOKS: Readonly<Record<FactionId, Look>> = {
  // a lump of rock is short and thick, a dart of water or fire long, a cut of wind longest and thin
  stone: { thick: 0.1, long: 0.12, wide: 0.07, tail: 0.36, bits: 6 },
  tide: { thick: 0.05, long: 0.2, wide: 0.055, tail: 0.5, bits: 7 },
  flame: { thick: 0.055, long: 0.19, wide: 0.07, tail: 0.52, bits: 6 },
  gale: { thick: 0.028, long: 0.34, wide: 0.04, tail: 0.66, bits: 5 },
}

/** Seconds a shot over `far` metres is in the air. */
export const timeOf = (far: number): number => Math.max(SHOTS.least, far / SHOTS.speed)

/** Where along a wall's part somebody at `x` strikes: straight ahead, or its nearest end. */
export const alongWall = (x: number, from: number, to: number): number => Math.min(to - 0.4, Math.max(from + 0.4, x))
