export { citySolids, cityGroundHeight, footprint, getCityTierBlueprint, isCityTier } from './blueprint.ts'
export { computeUnlockDelta, type CityUnlockDelta } from './unlock.ts'
export { CITY_UNLOCKS, TIER_SPECS, type CityUnlock, type TierSpec, type UnlockCategory } from './specs.ts'
export { CITY_FOUNDATION_DEPTH } from './ground.ts'
export {
  buildProgressiveCityShell, sharedCityKits,
  type CityPieceEvent, type CityQuality, type CityShell, type CityShellConfig, type CityShellHooks, type CityShellInfo, type UpgradeOptions,
} from './shell.ts'
export * from './types.ts'
