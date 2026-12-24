// The city's visible army: import from here, not from the files inside.
export * from './rules.ts'
export {
  FORMATION, bannerSpots, garrisonPosts, siteFromLayout,
  type BannerSpot, type Duty, type GarrisonSite, type MarchLane, type Post, type SoldierKind, type WallRun, type Yard,
} from './posts.ts'
export {
  GarrisonScalingController, LOD, createGarrison,
  type GarrisonOptions, type GarrisonState, type GarrisonSummary,
} from './controller.ts'
