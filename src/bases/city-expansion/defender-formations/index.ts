// Garrison formations for a base's defense (EB OV-48). Everything another part of the game may use; README.md has the wiring.
export {
  FORMATIONS, FORMATION_IDS, FORMING, enginesOf, pickTarget, planFormation, siteFromLayout,
  type FormationId, type FormationInfo, type FormationPlan, type FormationPost, type FormationSite, type FormationZone,
  type GarrisonFoe, type GarrisonMan, type GarrisonRole, type PostGroup, type PostStance, type WallSpot,
} from './formationPresets.ts'
export {
  BRIDGE, GarrisonOrderBridge, stanceFor, toWallDefense,
  type FormationItem, type GarrisonEvents, type GarrisonHost, type RefusedWhy,
} from './garrisonOrderBridge.ts'
export { FormationGroundPreview, PREVIEW, type PreviewOptions } from './formationGroundPreview.ts'
export { FormationMenu, type FormationMenuOptions } from './formationMenu.ts'
