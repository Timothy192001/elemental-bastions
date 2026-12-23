// The four factions' stat bars and what they do in a fight. Pure: no DOM, no Three.
import type { FactionId, StatBlock, StatId } from './types.ts'

export const FACTION_IDS: readonly FactionId[] = ['stone', 'gale', 'tide', 'flame']
export const STAT_IDS: readonly StatId[] = ['power', 'defense', 'agility', 'health', 'recovery', 'endurance']

/** Every faction spends the same number of points. */
export const STAT_TOTAL = 420

export const FACTION_STATS: Record<FactionId, StatBlock> = {
  stone: { power: 85, defense: 95, agility: 45, health: 70, recovery: 60, endurance: 65 },
  gale: { power: 55, defense: 45, agility: 95, health: 50, recovery: 95, endurance: 80 },
  tide: { power: 45, defense: 70, agility: 65, health: 95, recovery: 85, endurance: 60 },
  flame: { power: 95, defense: 65, agility: 70, health: 60, recovery: 45, endurance: 85 },
}

/** The two highest bars of each faction, its best first. */
export const SIGNATURE_STATS: Record<FactionId, readonly [StatId, StatId]> = {
  stone: ['defense', 'power'],
  gale: ['agility', 'recovery'],
  tide: ['health', 'recovery'],
  flame: ['power', 'endurance'],
}

export const STRENGTHS: Record<FactionId, string> = {
  stone: 'High Defense, High Strength',
  gale: 'High Agility, High Strategy',
  tide: 'High Health, High Recovery',
  flame: 'High Power, High Resistance',
}

export const WEAKNESSES: Record<FactionId, string> = {
  stone: 'Lower Agility',
  gale: 'Lower Defense and Health',
  tide: 'Lower Raw Power',
  flame: 'Lower Recovery',
}

export const MULTIPLIER = {
  /** The bar that changes nothing: an even share of the points. */
  neutral: STAT_TOTAL / STAT_IDS.length,
  /** Change per point away from neutral: the table's extremes (45 and 95) come to 10%. */
  perPoint: 0.004,
  /** No multiplier ever moves further than this from 1. */
  limit: 0.2,
} as const

/** What a faction's numbers are multiplied by. 1 = unchanged. */
export interface FactionMultipliers {
  /** Damage dealt (Power). */
  damage: number
  /** Damage taken, lower is better (Defense). */
  damageTaken: number
  /** Running speed (Agility). */
  moveSpeed: number
  /** Health at the start (Health). */
  maxHp: number
  /** How fast things come back, higher is better (Recovery). Use this or `cooldown` on one timer, never both. */
  recoveryRate: number
  /** How long a cool-down lasts, lower is better (Recovery). */
  cooldown: number
  /** Size of the pool abilities are paid from (Endurance). */
  abilityEndurance: number
}

/** A bar as a multiplier; `lowerIsBetter` turns it round, so a high bar shrinks the number. */
export function statMultiplier(value: number, lowerIsBetter = false): number {
  const change = (value - MULTIPLIER.neutral) * MULTIPLIER.perPoint * (lowerIsBetter ? -1 : 1)
  return 1 + Math.min(MULTIPLIER.limit, Math.max(-MULTIPLIER.limit, change))
}

export function multipliersFrom(s: StatBlock): FactionMultipliers {
  return {
    damage: statMultiplier(s.power),
    damageTaken: statMultiplier(s.defense, true),
    moveSpeed: statMultiplier(s.agility),
    maxHp: statMultiplier(s.health),
    recoveryRate: statMultiplier(s.recovery),
    cooldown: statMultiplier(s.recovery, true),
    abilityEndurance: statMultiplier(s.endurance),
  }
}

export const FACTION_MULTIPLIERS: Record<FactionId, Readonly<FactionMultipliers>> = {
  stone: multipliersFrom(FACTION_STATS.stone),
  gale: multipliersFrom(FACTION_STATS.gale),
  tide: multipliersFrom(FACTION_STATS.tide),
  flame: multipliersFrom(FACTION_STATS.flame),
}

export const statTotal = (s: StatBlock): number => STAT_IDS.reduce((sum, id) => sum + s[id], 0)
