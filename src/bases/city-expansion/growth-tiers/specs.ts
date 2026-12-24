// What each tier of the city is, and what it unlocks. Pure numbers.
import type { CityStats, CityTier, GateLevel, WallLine } from './types.ts'

export type LineId = 'court' | 'town' | 'merchant' | 'inner' | 'outer' | 'capital'

/** Every wall line the city will ever have, from the first day: nothing is ever built across one. */
export const LINES: Readonly<Record<LineId, Readonly<WallLine>>> = {
  court: { half: 38, chamfer: 0 },
  town: { half: 58, chamfer: 0 },
  /** Its wall comes down at tier 4 and the canal is dug along it. */
  merchant: { half: 86, chamfer: 0 },
  inner: { half: 126, chamfer: 30 },
  /** Its wall comes down at tier 5 and leaves the tree-lined boulevard. */
  outer: { half: 140, chamfer: 38.2 },
  capital: { half: 196, chamfer: 56 },
}

export const AVENUE_HALF = 5

/** Half the way through, half the whole gatehouse, how deep and how tall. */
export const GATES: Readonly<Record<GateLevel, Readonly<{ open: number; half: number; depth: number; height: number; tower: number }>>> = {
  1: { open: 3.4, half: 4.8, depth: 1.8, height: 6, tower: 0 },
  2: { open: 3.4, half: 9, depth: 6, height: 9, tower: 2.6 },
  3: { open: 3.8, half: 11.4, depth: 8, height: 13, tower: 3.5 },
  4: { open: 4.2, half: 13.8, depth: 9.5, height: 17, tower: 4.4 },
  5: { open: 5, half: 18.4, depth: 13, height: 26, tower: 6.2 },
}

export interface TierWall {
  id: string
  name: string
  line: LineId
  role: 'perimeter' | 'citadel' | 'inner' | 'outer'
  height: number
  thickness: number
  gate: GateLevel
  sides: number
}

const wall = (
  id: string, name: string, line: LineId, role: TierWall['role'], height: number, thickness: number, gate: GateLevel, sides: number,
): TierWall => ({ id, name, line, role, height, thickness, gate, sides })

export interface TierSpec {
  name: string
  walls: readonly TierWall[]
  /** Town plots added in this tier's new ring. */
  newPlots: number
  population: number
  garrison: number
}

/** `sides`: 1 = War Gate only, 3 = and one to each side, 4 = and one at the back. */
export const TIER_SPECS: Readonly<Record<CityTier, Readonly<TierSpec>>> = {
  1: {
    name: 'Starter Outpost',
    walls: [wall('wall-outpost', 'Outpost Wall', 'court', 'perimeter', 3.2, 1.1, 1, 1)],
    newPlots: 0, population: 60, garrison: 12,
  },
  2: {
    name: 'Fortified Town',
    walls: [wall('wall-town', 'Town Wall', 'town', 'perimeter', 5.6, 2, 2, 1)],
    newPlots: 18, population: 260, garrison: 40,
  },
  3: {
    name: 'Walled Keep',
    walls: [
      wall('wall-citadel', 'Citadel Ring', 'court', 'citadel', 9, 2.4, 3, 3),
      wall('wall-merchant', 'Merchant Wall', 'merchant', 'perimeter', 8, 2.8, 3, 3),
    ],
    newPlots: 28, population: 900, garrison: 160,
  },
  4: {
    name: 'Stronghold City',
    walls: [
      wall('wall-citadel', 'Citadel Ring', 'court', 'citadel', 12, 2.4, 3, 3),
      wall('wall-inner', 'High Wall', 'inner', 'inner', 12, 3.2, 4, 4),
      wall('wall-outer', 'Fore Wall', 'outer', 'outer', 7.5, 2.6, 3, 4),
    ],
    newPlots: 100, population: 2600, garrison: 520,
  },
  5: {
    name: 'Giant Capital City',
    walls: [
      wall('wall-citadel', 'Citadel Ring', 'court', 'citadel', 18, 2.4, 4, 3),
      wall('wall-inner', 'High Wall', 'inner', 'inner', 12, 3.2, 4, 4),
      wall('wall-capital', 'Capital Wall', 'capital', 'outer', 17, 4.4, 5, 4),
    ],
    newPlots: 214, population: 9000, garrison: 2000,
  },
}

export type UnlockCategory = 'district' | 'building' | 'ground' | 'defence' | 'landmark'

/** `id` is the id of a part of the blueprint. `until`: the last tier it stands at, where it is replaced later. */
export interface CityUnlock {
  id: string
  name: string
  category: UnlockCategory
  tier: CityTier
  until?: CityTier
}

const u = (tier: CityTier, category: UnlockCategory, id: string, name: string, until?: CityTier): CityUnlock =>
  until ? { id, name, category, tier, until } : { id, name, category, tier }

export const CITY_UNLOCKS: readonly CityUnlock[] = [
  u(1, 'district', 'founders-court', 'Founders Court'),
  u(1, 'ground', 'marketplace', 'Marketplace'),
  u(1, 'ground', 'training-ground', 'Soldier Training Ground'),
  u(1, 'building', 'blacksmith', 'Blacksmith'),
  u(1, 'building', 'hall', 'Command Hall'),
  u(1, 'defence', 'wall-outpost', 'Low Outpost Wall', 1),
  u(2, 'district', 'artisan-row', 'Artisan Row'),
  u(2, 'district', 'homesteads', 'Homesteads'),
  u(2, 'defence', 'wall-town', 'Town Wall and Stone Gatehouse', 2),
  u(3, 'district', 'merchant-ring', 'Merchant Ring'),
  u(3, 'building', 'barracks-wing', 'Barracks Wing'),
  u(3, 'ground', 'grand-plaza', 'Grand Plaza'),
  u(3, 'defence', 'wall-citadel', 'Inner Citadel Ring'),
  u(3, 'defence', 'wall-merchant', 'Merchant Wall and Corner Bastions', 3),
  u(4, 'district', 'canal-quarter', 'Canal Quarter'),
  u(4, 'district', 'terrace-quarter', 'Terrace Quarter'),
  u(4, 'building', 'war-hall', 'War Room Hall'),
  u(4, 'ground', 'parade-front', 'Parade Ground'),
  u(4, 'ground', 'parade-back', 'Drill Ground'),
  u(4, 'defence', 'wall-inner', 'High Wall'),
  u(4, 'defence', 'wall-outer', 'Fore Wall', 4),
  u(5, 'district', 'outer-west', 'Outer West District'),
  u(5, 'district', 'outer-east', 'Outer East District'),
  u(5, 'district', 'garrison-quarter', 'Garrison Quarter'),
  u(5, 'ground', 'garrison-parade', 'Great Garrison Parade Ground'),
  u(5, 'landmark', 'landmark', 'Great Faction Landmark'),
  u(5, 'defence', 'wall-capital', 'Capital Wall'),
]

export const STAT_KEYS: readonly (keyof CityStats)[] = [
  'span', 'plots', 'watchtowers', 'bastions', 'wallRings', 'gates', 'population', 'garrison',
]
