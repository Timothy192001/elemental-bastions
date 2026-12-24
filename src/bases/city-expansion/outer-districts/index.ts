// Outer city districts: five stamps that can be set down any number of times, and the ring that sets them round a city.
export {
  buildDistrictStamp, composeOuterCityRing, dispose, footprintOf, DistrictStamp, OuterCityRing, GROUND_LIFT,
  type DistrictStats, type DistrictView,
} from './build.ts'
export type { DistrictQuality } from './kit.ts'
export { DEFAULT_DENSITY, DISTRICT_DEPTH, DISTRICT_INFO, planDistrictStamp } from './plan.ts'
export { RING, planOuterCityRing, type OuterRingConfig, type OuterRingPlan, type RingSlot } from './ring.ts'
export {
  DISTRICT_KINDS, type DistrictPlan, type DistrictSolid, type DistrictStampConfig, type DistrictStampKind, type OuterTier, type StampOffset,
} from './types.ts'
