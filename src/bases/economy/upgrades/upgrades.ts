// Base upgrades (EB 2.2): what each of the five structures costs, needs and gives at levels 1-10.
// Pure data and rules: no storage, no DOM. Tests in upgrades.test.ts.

import { clamp, type Resources } from '../../core/index.ts'

export type BuildingId = 'outer-walls' | 'elemental-turrets' | 'blacksmith' | 'training-ground' | 'citadel-vault'

export const BUILDING_IDS: readonly BuildingId[] = [
  'outer-walls', 'elemental-turrets', 'blacksmith', 'training-ground', 'citadel-vault',
]

export const BUILDING_NAMES: Readonly<Record<BuildingId, string>> = {
  'outer-walls': 'Outer Walls',
  'elemental-turrets': 'Elemental Turrets',
  blacksmith: 'Blacksmith',
  'training-ground': 'Training Ground',
  'citadel-vault': 'Citadel Vault',
}

/** Every structure stands from the start, at level 1. */
export const MIN_LEVEL = 1
export const MAX_LEVEL = 10

/** What each structure gives. */
export interface BuildingStats {
  'outer-walls': {
    hp: number
    /** Share of breaching damage the walls shrug off, 0-1. */
    breachResistance: number
  }
  'elemental-turrets': {
    /** Shots a second. */
    fireRate: number
    /** Metres. */
    range: number
    /** Per shot. */
    damage: number
  }
  blacksmith: {
    /** The best gear tier that can be forged, 1-6: a new one at every even level. */
    gearTier: number
    /** Multiplier on forging pace. */
    forgeSpeed: number
  }
  'training-ground': {
    troopCapacity: number
    /** Multiplier on training pace. */
    trainSpeed: number
  }
  /** The most of each resource the base can hold. */
  'citadel-vault': { goldCap: number; essenceCap: number }
}

/** Costs and the vault's caps grow at one pace, so an upgrade takes the same share of a full vault at any level. */
export const UPGRADE_GROWTH = 1.6

/** What level 2 costs; every level after it is UPGRADE_GROWTH times the one before. */
export const BASE_COST: Readonly<Record<BuildingId, Readonly<Resources>>> = {
  'outer-walls': { gold: 150, essence: 20 },
  'elemental-turrets': { gold: 180, essence: 35 },
  blacksmith: { gold: 160, essence: 30 },
  'training-ground': { gold: 140, essence: 20 },
  'citadel-vault': { gold: 120, essence: 15 },
}

/** `building` may be at most `lag` levels behind the level being bought. */
export interface UpgradeRule {
  building: BuildingId
  lag: number
}

/** Everything but the vault needs the vault close behind: that is what makes each cost fit in storage. */
export const UPGRADE_RULES: Readonly<Record<BuildingId, readonly UpgradeRule[]>> = {
  'outer-walls': [{ building: 'citadel-vault', lag: 1 }],
  'elemental-turrets': [{ building: 'citadel-vault', lag: 1 }, { building: 'outer-walls', lag: 1 }],
  blacksmith: [{ building: 'citadel-vault', lag: 1 }],
  'training-ground': [{ building: 'citadel-vault', lag: 1 }, { building: 'blacksmith', lag: 2 }],
  'citadel-vault': [{ building: 'outer-walls', lag: 1 }],
}

export type BuildingLevels = Record<BuildingId, number>

/** The part of a save the upgrades read and change; a bigger object with these fields works too. */
export interface UpgradeState {
  levels: Readonly<BuildingLevels>
  resources: Readonly<Resources>
}

export function starterLevels(): BuildingLevels {
  return {
    'outer-walls': MIN_LEVEL,
    'elemental-turrets': MIN_LEVEL,
    blacksmith: MIN_LEVEL,
    'training-ground': MIN_LEVEL,
    'citadel-vault': MIN_LEVEL,
  }
}

/** A whole level within 1-10, whatever was stored. */
function cleanLevel(level: number): number {
  return Number.isNaN(level) ? MIN_LEVEL : clamp(Math.floor(level), MIN_LEVEL, MAX_LEVEL)
}

/** Rounded to a price that reads well: to 1 below 100, to 5 below 1000, to 25 above. */
function price(v: number): number {
  const step = v < 100 ? 1 : v < 1000 ? 5 : 25
  return Math.round(v / step) * step
}

/** A decimal without floating-point dust. */
function tidy(v: number): number {
  return Math.round(v * 100) / 100
}

/** `n` is the number of levels above the first. */
const STATS: { readonly [B in BuildingId]: (n: number) => BuildingStats[B] } = {
  'outer-walls': (n) => ({ hp: Math.round(2000 * 1.18 ** n), breachResistance: tidy(0.05 + 0.05 * n) }),
  'elemental-turrets': (n) => ({
    fireRate: tidy(0.5 + 0.05 * n),
    range: tidy(22 + 1.5 * n),
    damage: Math.round(20 * 1.15 ** n),
  }),
  blacksmith: (n) => ({ gearTier: 1 + Math.ceil(n / 2), forgeSpeed: tidy(1 + 0.1 * n) }),
  'training-ground': (n) => ({ troopCapacity: 20 + 10 * n, trainSpeed: tidy(1 + 0.15 * n) }),
  'citadel-vault': (n) => ({ goldCap: price(1000 * UPGRADE_GROWTH ** n), essenceCap: price(200 * UPGRADE_GROWTH ** n) }),
}

/** What `building` gives at `level` (held within 1-10). */
export function getBuildingStats<B extends BuildingId>(building: B, level: number): BuildingStats[B] {
  return STATS[building](cleanLevel(level) - MIN_LEVEL)
}

/** What going up to `nextLevel` costs; null when that is not a level to buy (only 2-10 are). */
export function getUpgradeCost(building: BuildingId, nextLevel: number): Resources | null {
  if (!Number.isInteger(nextLevel) || nextLevel <= MIN_LEVEL || nextLevel > MAX_LEVEL) return null
  const k = UPGRADE_GROWTH ** (nextLevel - MIN_LEVEL - 1)
  const base = BASE_COST[building]
  return { gold: price(base.gold * k), essence: price(base.essence * k) }
}

/** The levels other structures must have reached before `building` may go up to `nextLevel`. */
export function getPrerequisites(building: BuildingId, nextLevel: number): { building: BuildingId; level: number }[] {
  return UPGRADE_RULES[building]
    .map((r) => ({ building: r.building, level: nextLevel - r.lag }))
    .filter((r) => r.level > MIN_LEVEL)
}

/** Why an upgrade cannot be bought now, for the panel to say. */
export type UpgradeBlock =
  | { reason: 'max-level' }
  | { reason: 'prerequisite'; building: BuildingId; level: number }
  | { reason: 'resources'; missing: Resources }

/** What stands in the way of the next level of `building`; null if nothing does. */
export function upgradeBlock(state: UpgradeState, building: BuildingId): UpgradeBlock | null {
  const next = cleanLevel(state.levels[building]) + 1
  const cost = getUpgradeCost(building, next)
  if (!cost) return { reason: 'max-level' }
  const unmet = getPrerequisites(building, next).find((r) => cleanLevel(state.levels[r.building]) < r.level)
  if (unmet) return { reason: 'prerequisite', ...unmet }
  const { gold, essence } = state.resources
  if (gold >= cost.gold && essence >= cost.essence) return null
  return {
    reason: 'resources',
    missing: { gold: Math.max(0, cost.gold - gold), essence: Math.max(0, cost.essence - essence) },
  }
}

export function canUpgrade(state: UpgradeState, building: BuildingId): boolean {
  return upgradeBlock(state, building) === null
}

/** A new state with the upgrade bought and paid for; the very same state if it cannot be. */
export function applyUpgrade<S extends UpgradeState>(state: S, building: BuildingId): S {
  const next = cleanLevel(state.levels[building]) + 1
  const cost = getUpgradeCost(building, next)
  if (!cost || !canUpgrade(state, building)) return state
  return {
    ...state,
    levels: { ...state.levels, [building]: next },
    resources: {
      ...state.resources,
      gold: state.resources.gold - cost.gold,
      essence: state.resources.essence - cost.essence,
    },
  }
}
