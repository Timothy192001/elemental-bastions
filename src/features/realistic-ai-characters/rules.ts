// Who gets how much of the hero (pure): the bands of detail of the walls' soldiers, and which layers of the player's own
// fighter the other fighters of a match wear.
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'

/** the walkable city's own steps of quality */
export type Quality = 'low' | 'medium' | 'high'
/** 0: the hero's whole shape. 1: the townsfolk's shape from further off. 2: his silhouette, for a crowd. */
export type Band = 0 | 1 | 2
export const BANDS: readonly Band[] = [0, 1, 2]

/** Whose clothes each soldier wears (`hero-grade-npcs/wardrobe.ts`): plate and helm, battle gear, a hooded robe. */
export const TRADE_OF: Readonly<Record<SoldierRole, CitizenRole>> = { guard: 'guard', archer: 'recruit', caster: 'villager' }

export interface Detail {
  /** at most so many in the first two bands, the nearest first, and no further off than this (m) */
  most: readonly [number, number]
  reach: readonly [number, number]
  /** pictures between two poses of a body, per band */
  every: readonly [number, number, number]
  /** bands that throw the sun's shadow */
  shadows: readonly [boolean, boolean, boolean]
}
export const DETAIL: Readonly<Record<Quality, Detail>> = {
  low: { most: [2, 6], reach: [6.5, 15], every: [1, 2, 3], shadows: [true, false, false] },
  medium: { most: [3, 10], reach: [8.5, 20], every: [1, 1, 2], shadows: [true, true, false] },
  high: { most: [5, 14], reach: [11, 26], every: [1, 1, 2], shadows: [true, true, true] },
}
/** Which of the townsfolk's shapes the first band has (`hero-grade-npcs/wardrobe.ts` `GRAIN`). */
export const FINE: Readonly<Record<Quality, 'low' | 'high'>> = { low: 'low', medium: 'low', high: 'high' }
/** triangles of the silhouette, at most */
export const CROWD_TRIANGLES = 1300
/** m further off (or places further back) before somebody loses what they have: nobody flickers between two shapes */
export const SLACK = { reach: 1.5, places: 1 } as const

/** The band of whoever is `rank`th nearest (from 0), `away` metres off, and was in band `was`. */
export function bandOf(d: Detail, rank: number, away: number, was: Band): Band {
  for (const b of [0, 1] as const) {
    const had = was <= b
    const places = (b === 0 ? d.most[0] : d.most[0] + d.most[1]) + (had ? SLACK.places : 0)
    if (rank < places && away < d.reach[b] + (had ? SLACK.reach : 0)) return b
  }
  return 2
}

/** Behind the picture, or well out of it? (`along`: metres ahead of the camera.) A shadow's length is left as room. */
export const unseen = (along: number, away: number): boolean => along < away * 0.4 - 5

// ---- the other fighters of a match ----

export type Tier = 'low' | 'medium' | 'high'
/** The modes of a few fighters each, seen close all along. */
export const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
export const OFF_FIELD: ReadonlySet<string> = new Set(['menu', 'city', 'visit', 'base'])

export interface Care {
  /** fighters with all of it, and how near they have to be (m) */
  most: number
  reach: number
}
export const CARE: Readonly<Record<Tier, Care>> = {
  low: { most: 1, reach: 10 },
  medium: { most: 2, reach: 14 },
  high: { most: 4, reach: 20 },
}
/** m, and places, before somebody who has it loses it again */
export const KEEP = { reach: 4, places: 1 } as const

/**
 * Everything the player's own fighter has? In a duel the foe has it wherever they stand; in a battle whoever is near.
 * What needs a shader of its own (skin, cloth, hands) is for the duels only: there it is put on behind the loading screen.
 */
export function cared(mode: string, tier: Tier, rank: number, away: number, had: boolean): boolean {
  if (OFF_FIELD.has(mode)) return false
  const c = CARE[tier]
  const slack = had ? KEEP.places : 0
  if (DUELS.has(mode)) return rank < Math.max(1, c.most) + slack
  return rank < c.most + slack && away < c.reach + (had ? KEEP.reach : 0)
}
export const shaded = (mode: string): boolean => DUELS.has(mode)
