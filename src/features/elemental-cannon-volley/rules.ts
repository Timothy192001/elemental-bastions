// The volley's numbers and its clock (pure): which orders it answers, how a barrel is thrown back and runs out again, and
// how each faction's shock front spreads.
import type { FactionId } from '../../bases/core/index.ts'
import { CANNON, type SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'

/** The orders that hold the walls. A sally is an attack: under it the guns fire as they always did. */
export const DEFENSIVE: ReadonlySet<SoldierOrder> = new Set<SoldierOrder>(['hold-ramparts', 'lockdown-gate', 'man-cannons', 'focus-breachers'])

export const KICK = {
  /** s: all the way back, then held there, then out again */
  snap: 0.03,
  hold: 0.1,
  out: 0.75,
  /** when `recoilOf` (wall-defense) has a barrel all the way back */
  peak: 0.07,
  /** the mouth's nod after the shot: how fast it swings (rad/s) and dies down (1/s) */
  swing: 30,
  calm: 8,
} as const

/** The age of a shot that the ramparts' own recoil is asked for, `t` seconds after it: back twice as fast, held a moment. */
export function kickAge(t: number): number {
  if (t <= 0) return 0
  if (t < KICK.snap) return (t / KICK.snap) * KICK.peak
  if (t < KICK.hold) return KICK.peak
  if (t < KICK.out) return KICK.peak + ((t - KICK.hold) / (KICK.out - KICK.hold)) * (CANNON.kickTime - KICK.peak)
  return Math.max(t, CANNON.kickTime)
}

export interface Style {
  /** how far its mouth nods (radians) */
  nod: number
  /** smoke, and how it leaves: m/s2 up */
  smoke: number
  lift: number
  /** the shock front: its reach as a share of the blast, how high it stands (m), and seconds */
  reach: number
  tall: number
  time: number
}

export const STYLES: Readonly<Record<FactionId, Style>> = {
  flame: { nod: 0.05, smoke: 0x4a3d37, lift: 0.55, reach: 1.2, tall: 1.5, time: 0.55 },
  tide: { nod: 0.04, smoke: 0xb9d3de, lift: 0.12, reach: 1.2, tall: 1.2, time: 0.7 },
  stone: { nod: 0.065, smoke: 0x9a8c74, lift: 0.18, reach: 1.45, tall: 1.1, time: 0.6 },
  gale: { nod: 0.035, smoke: 0xd5dee0, lift: 0.35, reach: 1.25, tall: 1.9, time: 0.45 },
}

/** Up first, then to and fro until it is still. */
export function nodAt(t: number, nod: number): number {
  if (t <= 0 || t >= KICK.out) return 0
  return nod * Math.sin(t * KICK.swing) * Math.exp(-KICK.calm * t)
}

export type Tier = 'low' | 'medium' | 'high'
/** Cards of smoke at once, and the share of them a shot leaves. */
export const SMOKE: Readonly<Record<Tier, { most: number; share: number }>> = {
  low: { most: 96, share: 0.5 },
  medium: { most: 180, share: 0.75 },
  high: { most: 280, share: 1 },
}
/** A burst that comes down this far over any floor (m) strikes a body or a wall: no front runs over the ground. */
export const HIGH = 2.2
