// Street micro-details: 24 handcrafted small props, six to a faction, and the scatter that sets them out in any district.
export { FACTION_PROPS, MICRO_PROPS, MICRO_PROP_IDS, type MicroPropInfo } from './catalog.ts'
export { COURTYARD_GROUPS, type MicroGroup } from './courtyardDressing.ts'
export { dressDistricts, MICRO_QUALITY, StreetMicroDetails, type MicroDetailsOptions, type MicroQuality, type MicroStats } from './dressing.ts'
export { microGeometry } from './factionMicroProps.ts'
export {
  districtSeed, microSolids, offsetPoint, SCATTER, scatterDistricts, scatterMicroDetails, siteFromLayout, type PlacedDistrict,
} from './scatter.ts'
export type {
  AreaKind, DressingArea, DressingPath, DressingSite, DressingSolid, KeepClear, MicroPlacement, MicroPropId, MicroSolid, ScatterOptions, SiteOffset,
} from './types.ts'
