// How many soldiers a city shows, and what its Skill Points do for them.
// Pure data and rules: no storage, no DOM, no Three. Tests in army-scaling.test.ts.
import { clamp } from '../../core/index.ts'
import { MAX_LEVEL } from '../../economy/upgrades/index.ts'

export type ArmyQuality = 'low' | 'medium' | 'high'

export type GarrisonTrack = 'morale' | 'drill' | 'capacity' | 'walls' | 'mastery'

export const GARRISON_TRACKS: readonly GarrisonTrack[] = ['morale', 'drill', 'capacity', 'walls', 'mastery']

export const GARRISON_TRACK_NAMES: Readonly<Record<GarrisonTrack, string>> = {
  morale: 'Army Morale',
  drill: 'Drill Speed',
  capacity: 'Garrison Capacity',
  walls: 'Wall Readiness',
  mastery: 'Faction Mastery',
}

/** What the player sees change, for a tooltip. */
export const GARRISON_TRACK_LOOKS: Readonly<Record<GarrisonTrack, string>> = {
  morale: 'More faction banners over the ranks',
  drill: 'Quicker drills and a brisker march',
  capacity: 'More soldiers stationed in the city',
  walls: 'More of the army up on the battlements',
  mastery: 'Elite armour trim and the veterans\' aura',
}

export const ARMY = {
  /** City levels, 1 (starter base) to 5 (giant city). */
  topLevel: 5,
  /** Fewest and most soldiers seen at each city level. */
  fewest: [8, 24, 52, 96, 150],
  most: [16, 48, 100, 190, 300],
  /** How the room between them is filled: by the barracks' level, and by Garrison Capacity. */
  fill: { barracks: 0.6, capacity: 0.4 },
  /** Most soldiers drawn per picture quality; a phone still shows a full giant army. */
  drawn: { low: 200, medium: 260, high: 300 } as Readonly<Record<ArmyQuality, number>>,
  /** Skill Points a city earns: per city level, and per barracks level. */
  points: { perCityLevel: 3, perBarracksLevel: 1 },
  topRank: 5,
  /** What each rank of a track costs, first to fifth. */
  rankCost: [1, 1, 2, 2, 3],
  /** What each track gives at rank 5 (every rank gives a fifth of it). */
  bonus: { morale: 0.2, drill: 0.4, capacity: 1, walls: 0.25, mastery: 0.15 },
  /** Share of the army on the walls with no points in Wall Readiness, and what rank 5 adds. */
  wallShare: { base: 0.24, extra: 0.14 },
  /** Share of the army that are veterans at Faction Mastery 5. */
  veterans: 0.6,
  banners: { base: 2, perMorale: 2, perMastery: 1, perCityLevel: 1 },
} as const

export type GarrisonAllocation = Record<GarrisonTrack, number>

export interface ArmyInputs {
  /** 1-5; a part of a level counts too, so the army can grow bit by bit toward the next one. */
  cityLevel: number
  /** The Training Ground's level, 1-10. */
  barracksLevel: number
  /** Garrison Capacity's rank, 0-5. */
  capacityRank?: number
  quality?: ArmyQuality
}

const num = (n: unknown, or: number): number => (typeof n === 'number' && Number.isFinite(n) ? n : or)
const rank = (n: unknown): number => clamp(Math.floor(num(n, 0)), 0, ARMY.topRank)

export const cityLevelOf = (n: number): number => clamp(num(n, 1), 1, ARMY.topLevel)
export const barracksLevelOf = (n: number): number => clamp(Math.floor(num(n, 1)), 1, MAX_LEVEL)

/** The city's level, 1-5, from a base level on the upgrades' 1-10 scale. */
export function cityLevelFromBase(baseLevel: number): number {
  return 1 + ((clamp(num(baseLevel, 1), 1, MAX_LEVEL) - 1) * (ARMY.topLevel - 1)) / (MAX_LEVEL - 1)
}

/** How many soldiers stand in the city. Never fewer after an upgrade of any kind. */
export function computeVisibleArmyCount(inputs: ArmyInputs): number {
  const level = cityLevelOf(inputs.cityLevel) - 1
  const lo = Math.floor(level)
  const hi = Math.min(ARMY.topLevel - 1, lo + 1)
  const part = level - lo
  const fewest = ARMY.fewest[lo] + (ARMY.fewest[hi] - ARMY.fewest[lo]) * part
  const most = ARMY.most[lo] + (ARMY.most[hi] - ARMY.most[lo]) * part
  const fill =
    (ARMY.fill.barracks * (barracksLevelOf(inputs.barracksLevel) - 1)) / (MAX_LEVEL - 1) +
    (ARMY.fill.capacity * rank(inputs.capacityRank)) / ARMY.topRank
  return Math.min(ARMY.drawn[inputs.quality ?? 'high'], Math.round(fewest + (most - fewest) * fill))
}

/** Skill Points the city has earned; `extra` are points from elsewhere, such as the hero's mastery. */
export function garrisonPoints(cityLevel: number, barracksLevel: number, extra = 0): number {
  return (
    Math.floor(cityLevelOf(cityLevel)) * ARMY.points.perCityLevel +
    barracksLevelOf(barracksLevel) * ARMY.points.perBarracksLevel +
    Math.max(0, Math.floor(num(extra, 0)))
  )
}

export const noAllocation = (): GarrisonAllocation => ({ morale: 0, drill: 0, capacity: 0, walls: 0, mastery: 0 })

/** Any stored value made into a sound allocation. */
export function normalizeAllocation(value: unknown): GarrisonAllocation {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<GarrisonTrack, unknown>>
  const out = noAllocation()
  for (const t of GARRISON_TRACKS) out[t] = rank(v[t])
  return out
}

/** What the next rank of a track costs, or null at the top. */
export function nextRankCost(a: GarrisonAllocation, track: GarrisonTrack): number | null {
  const r = rank(a[track])
  return r >= ARMY.topRank ? null : ARMY.rankCost[r]
}

export function spentGarrisonPoints(a: GarrisonAllocation): number {
  let sum = 0
  for (const t of GARRISON_TRACKS) for (let r = 0; r < rank(a[t]); r++) sum += ARMY.rankCost[r]
  return sum
}

/** One more rank of a track, or null when `earned` points do not stretch to it. */
export function allocateGarrisonPoint(
  a: GarrisonAllocation,
  track: GarrisonTrack,
  earned: number,
): GarrisonAllocation | null {
  const cost = nextRankCost(a, track)
  if (cost === null || spentGarrisonPoints(a) + cost > earned) return null
  return { ...a, [track]: rank(a[track]) + 1 }
}

export type MasteryTitle = 'Levy' | 'Drilled' | 'Seasoned' | 'Sworn' | 'Legendary'
const TITLES: readonly MasteryTitle[] = ['Levy', 'Drilled', 'Seasoned', 'Sworn', 'Legendary']

/** The base's mastery: how far its Skill Points have been put to use. */
export function baseMastery(a: GarrisonAllocation): { title: MasteryTitle; share: number } {
  const all = ARMY.rankCost.reduce((n, c) => n + c, 0) * GARRISON_TRACKS.length
  const share = spentGarrisonPoints(a) / all
  return { title: TITLES[Math.min(TITLES.length - 1, Math.floor(share * TITLES.length))], share }
}

export interface GarrisonStats {
  /** Multipliers; 1 is no bonus. */
  morale: number
  drillSpeed: number
  wallDefense: number
  factionPower: number
}

export interface GarrisonBonuses {
  stats: GarrisonStats
  capacityRank: number
  look: {
    /** Share of the army in elite trim, and how bright that trim is, 0-1. */
    veteranShare: number
    trim: number
    /** Strength of the veterans' aura, 0-1. */
    aura: number
    banners: number
    /** Share of the army on the battlements. */
    wallShare: number
    /** Pace of drills and marching; 1 is the usual. */
    drillPace: number
    marchPace: number
  }
}

const PLAIN: GarrisonStats = { morale: 1, drillSpeed: 1, wallDefense: 1, factionPower: 1 }

/** The bonuses of an allocation laid over the army's own numbers, and how they show. */
export function applySkillPointBonuses(
  allocation: Partial<GarrisonAllocation>,
  base: GarrisonStats = PLAIN,
  cityLevel = 1,
): GarrisonBonuses {
  const a = normalizeAllocation(allocation)
  const at = (t: GarrisonTrack): number => a[t] / ARMY.topRank
  const b = ARMY.bonus
  return {
    stats: {
      morale: base.morale * (1 + b.morale * at('morale')),
      drillSpeed: base.drillSpeed * (1 + b.drill * at('drill')),
      wallDefense: base.wallDefense * (1 + b.walls * at('walls')),
      factionPower: base.factionPower * (1 + b.mastery * at('mastery')),
    },
    capacityRank: a.capacity,
    look: {
      veteranShare: ARMY.veterans * at('mastery'),
      trim: a.mastery === 0 ? 0 : 0.5 + 0.5 * at('mastery'),
      aura: a.mastery < 2 ? 0 : at('mastery'),
      banners:
        ARMY.banners.base +
        ARMY.banners.perCityLevel * Math.floor(cityLevelOf(cityLevel)) +
        ARMY.banners.perMorale * a.morale +
        ARMY.banners.perMastery * a.mastery,
      wallShare: ARMY.wallShare.base + ARMY.wallShare.extra * at('walls'),
      drillPace: 1 + b.drill * at('drill'),
      marchPace: 1 + 0.4 * b.drill * at('drill'),
    },
  }
}
