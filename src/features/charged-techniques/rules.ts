// Charged techniques in numbers (pure): what each element lets go when a held move is released, how it grows with the
// charge, and the steps of the rising tone. When a button counts as held, and what the held move itself gains, is decided in
// src/game/hold-charge.ts; nothing of that is repeated here.
import type { ChargeElement } from '../../game/hold-charge.ts'

/** A release below this charge is only the move itself. (The game's own shock round the hero begins here too.) */
export const FROM = 0.3

export interface Technique {
  readonly name: string
  /** 'run': a front that runs out ahead and goes through whoever it meets; 'fall': something that comes down on a spot */
  readonly way: 'run' | 'fall'
  /** a front: m/s, metres, half its width. A fall: seconds in the air (`speed`), furthest spot, radius of the blow */
  readonly speed: number
  readonly range: number
  readonly half: number
  /** a body whose feet are higher than this is cleared by it (m) */
  readonly high: number
  /** at a full charge: damage, shove and lift (m/s) */
  readonly damage: number
  readonly knock: number
  readonly launch: number
  readonly soak: boolean
  /** drawn size: half across, half up, half along (m) */
  readonly size: readonly [number, number, number]
}

export const TECHNIQUES: Readonly<Record<ChargeElement, Technique>> = {
  // narrow and long, and it wets
  tide: { name: 'Pressure Jet', way: 'run', speed: 27, range: 15, half: 0.8, high: 2.2, damage: 11, knock: 11, launch: 1, soak: true, size: [0.42, 0.42, 2.2] },
  // slow and round: seen coming, and a jump clears it
  stone: { name: 'Seismic Boulder', way: 'fall', speed: 0.34, range: 7.5, half: 2.8, high: 1, damage: 14, knock: 8, launch: 4.5, soak: false, size: [0.95, 0.85, 0.95] },
  // the thinnest, the fastest and the hardest of the three that run
  flame: { name: 'Fire Lance', way: 'run', speed: 38, range: 17, half: 0.6, high: 2.2, damage: 15, knock: 6, launch: 1, soak: false, size: [0.3, 0.3, 1.9] },
  // wide and tall: neither a side step nor a jump gets out of it
  gale: { name: 'Wind Shear', way: 'run', speed: 34, range: 16, half: 1.9, high: 3.4, damage: 13, knock: 15, launch: 2.5, soak: false, size: [1.9, 0.5, 0.6] },
}

const clamp01 = (v: number): number => (v > 0 ? Math.min(1, v) : 0)

/** How much of a technique's numbers a charge gives: 0 below `FROM`, then 0.45 to 1. */
export const strength = (level: number): number => (level < FROM ? 0 : 0.45 + 0.55 * clamp01((level - FROM) / (1 - FROM)))

// ---- the city's wall ---------------------------------------------------------------------------------------------------

/** What a charged throw from a wall leaves where it comes down, at a full charge. */
export interface WallTechnique {
  readonly look: 'wave' | 'shock' | 'magma' | 'gust'
  readonly damage: number
  readonly radius: number
  readonly size: number
  readonly knock?: number
  readonly launch?: number
  readonly stagger?: number
  readonly slow?: number
  readonly burn?: number
  readonly roll?: number
  readonly rollSpeed?: number
}
export const WALL_TECHNIQUES: Readonly<Record<ChargeElement, WallTechnique>> = {
  tide: { look: 'wave', damage: 16, radius: 2.2, size: 0.5, knock: 6, slow: 2, roll: 9, rollSpeed: 14 },
  stone: { look: 'shock', damage: 22, radius: 4.6, size: 0.6, launch: 4, stagger: 0.8 },
  flame: { look: 'magma', damage: 20, radius: 2.8, size: 0.4, burn: 3 },
  gale: { look: 'gust', damage: 22, radius: 3, size: 0.5, knock: 12, launch: 3, roll: 10, rollSpeed: 18 },
}

// ---- the rising tone ---------------------------------------------------------------------------------------------------

/** The charge at which each tone sounds, and how far above the first it is (semitones). The last one is the full charge. */
export const STEPS = [
  { at: 0.02, semi: 0 },
  { at: 0.34, semi: 4 },
  { at: 0.67, semi: 7 },
  { at: 1, semi: 12 },
] as const

/** How many of the steps a charge has reached. */
export function stepsAt(on: boolean, level: number): number {
  if (!on) return 0
  let n = 0
  while (n < STEPS.length && level >= STEPS[n].at) n++
  return n
}
export const rateOf = (semi: number): number => 2 ** (semi / 12)

// ---- the hands ---------------------------------------------------------------------------------------------------------

export const AURA = {
  /** its radius round a fist as it begins and at a full charge (m) */
  small: 0.09,
  big: 0.21,
  /** seconds to come, and to go */
  into: 0.14,
  out: 0.16,
} as const
