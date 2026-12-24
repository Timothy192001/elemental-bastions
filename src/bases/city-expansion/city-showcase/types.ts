// What the showcase shows, and what it asks of a city. Any city that fits `ShowcaseCity` can be flown over: see
// adapters.ts for the two shapes our city kits come in.
import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { CitySite } from './site.ts'

export type ShowcaseTier = 1 | 2 | 3 | 4 | 5

export const SHOWCASE_TIERS: readonly ShowcaseTier[] = [1, 2, 3, 4, 5]

/** The same names as the growth tiers use. */
export const TIER_NAMES: Readonly<Record<ShowcaseTier, string>> = {
  1: 'Starter Outpost',
  2: 'Fortified Town',
  3: 'Walled Keep',
  4: 'Stronghold City',
  5: 'Giant Capital City',
}

export function toTier(v: number): ShowcaseTier {
  const n = Math.round(v)
  return (n >= 5 ? 5 : n >= 1 ? n : 1) as ShowcaseTier
}

export interface CityRequest {
  faction: FactionId
  /** The same faction, tier and seed must always give the same city. */
  seed: number
  tier: ShowcaseTier
}

/** A city on show. Its root stands at 0, 0, 0 when it is handed over; the controller places it. */
export interface ShowcaseCity {
  readonly root: THREE.Object3D
  /** The ground it stands on and how high it is built, in the root's own metres. Without it a rough guess is used. */
  siteOf?(tier: ShowcaseTier): CitySite
  /** Grow or shrink in place over `seconds`. Without it, or when it returns false, the city is built anew. */
  growTo?(tier: ShowcaseTier, seconds: number): boolean
  update?(dt: number, camera: THREE.Camera): void
  dispose(): void
}

export type CityBuilder = (request: Readonly<CityRequest>) => ShowcaseCity | Promise<ShowcaseCity>
