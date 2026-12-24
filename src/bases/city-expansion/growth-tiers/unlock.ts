// What growing from one tier to another brings, for the upgrade screen. Pure.
import { getCityTierBlueprint, isCityTier } from './blueprint.ts'
import { CITY_UNLOCKS, STAT_KEYS, TIER_SPECS, type CityUnlock } from './specs.ts'
import type { CityStats, CityTier, StatKey } from './types.ts'

export interface CityUnlockDelta {
  fromTier: CityTier
  toTier: CityTier
  fromName: string
  toName: string
  /** Standing at `toTier` and not at `fromTier`, in the order they are built. */
  unlocked: readonly CityUnlock[]
  /** Standing at `fromTier` and gone by `toTier`: the walls the city outgrew (or what is lost going down). */
  retired: readonly CityUnlock[]
  /** Whether the Citadel hall is rebuilt in place. */
  hallRebuilt: boolean
  stats: Readonly<Record<StatKey, Readonly<{ from: number; to: number; change: number }>>>
  /** How long the shell takes over the change unless told otherwise. */
  seconds: number
}

const standsAt = (u: CityUnlock, tier: CityTier): boolean => u.tier <= tier && (u.until ?? 5) >= tier

/** None of the stats depend on the faction or the seed: the test holds every city to that. */
const statsAt = (tier: CityTier): CityStats => getCityTierBlueprint(tier, 'stone', 1).stats

/** What changes between two tiers, either way; nothing if they are the same. */
export function computeUnlockDelta(fromTier: CityTier, toTier: CityTier): CityUnlockDelta {
  for (const t of [fromTier, toTier]) if (!isCityTier(t)) throw new RangeError(`City tier must be 1 to 5, not ${String(t)}`)
  const from = statsAt(fromTier)
  const to = statsAt(toTier)
  const stats = {} as Record<StatKey, { from: number; to: number; change: number }>
  for (const k of STAT_KEYS) stats[k] = { from: from[k], to: to[k], change: to[k] - from[k] }
  const steps = Math.abs(toTier - fromTier)
  return {
    fromTier, toTier, fromName: TIER_SPECS[fromTier].name, toName: TIER_SPECS[toTier].name,
    unlocked: CITY_UNLOCKS.filter((u) => standsAt(u, toTier) && !standsAt(u, fromTier)),
    retired: CITY_UNLOCKS.filter((u) => standsAt(u, fromTier) && !standsAt(u, toTier)),
    hallRebuilt: steps > 0,
    stats,
    seconds: steps === 0 ? 0 : 4 + Math.max(fromTier, toTier) * 0.6 + (steps - 1),
  }
}
