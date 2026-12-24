// The home city on foot. `createWalkableHub({ scene, camera, element, faction, onAction })`, then `hub.update(dt)` once a
// frame; README.md has the wiring. Import from here, never from a file inside.
export { createWalkableHub, WalkableHub, type HubStep, type WalkableHubOptions } from './hubController.ts'
export { STATIONS, STATION_IDS, type StationAction, type StationId, type StationInfo } from './stations.ts'
export { matchCitySite, turnedBox, roundPost, type HubProp, type HubSite, type HubStairs, type PropKind, type StationSpot, type WalkRail, type WallWalk } from './site.ts'
export { HubGround, GROUND, type Deck, type HubSolid, type HubSurface } from './ground.ts'
export { ProximityTriggers, TRIGGER, type TriggerEvent, type TriggerFrame } from './proximityTriggers.ts'
export { HubWalker, HUB_PACE, type HubInput, type HubMoves } from './hubWalker.ts'
export { FollowCamera, FOLLOW, type FollowFrame } from './followCamera.ts'
export { WalkupPrompts, promptPlace, type PanelContent, type PromptEvents } from './walkupPrompts.ts'
export type { HubDevice, HubHands } from './hubControls.ts'
