// The city's map, compass, waypoints and signposts. Import from here only; see README.md.
export {
  CityNavigation, createCityNavigation, dispose, setWaypoint, updatePlayerPose,
  type CityNavigationOptions, type TravelSpot,
} from './navigation.ts'
export { CityNavigationHUD, type CityNavigationHudOptions } from './hud.ts'
export { CityNavigator, type NavigatorEvents, type PlayerPose, type Waypoint } from './navigator.ts'
export {
  KEY_KINDS, KIND_NAMES, buildingsFromPieces, cityMapFromBlueprint, cityMapFromLayout, cityMapFromPieces, withBuildings,
  type BlueprintLike, type CityMap, type CityPlace, type CustomBuilding, type PieceSpotLike, type PlaceKind,
} from './map.ts'
export type { SignBoard, Signpost } from './posts.ts'
export type { NavQuality } from './signposts.ts'
