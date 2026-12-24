// Upper-wall defense (EB OV-32). Everything another part of the game may use; see README.md for the wiring.
export { WallDefense, type WallDefenseHost, type WallDefenseOptions, type WallFrame, type WallSound } from './wallDefense.ts'
export { RampartWalker, type RampartInput, type RampartWalkerState } from './rampartWalker.ts'
export {
  RAMPART, RampartSpace, planRamparts, type Bastion, type Block, type Floor, type RampartPlan, type RampartStair, type SpaceOptions, type WallSide,
} from './rampartWalkway.ts'
export { RampartRoutes, type WayPoint } from './rampartRoutes.ts'
export { type Vec3, flightAt, landing, lobOver, pitchFor } from './ballistics.ts'
export { AIMING, WALL_ABILITIES, WallCaster, aimFrom, elevationBonus, rayToGround, type Aim, type AimRay, type HitEffects, type WallAbility } from './elevatedAiming.ts'
export { SHOTS, SiegeShots, type Impact, type ShotSource, type ShotSpec, type WallBlow, type WallFoe } from './siegeShots.ts'
export { CANNON, CANNON_LOAD, CANNON_NAMES, CANNON_SHELLS, WallCannons, gunnerSpot, muzzleOf, type WallCannon } from './wallCannons.ts'
export {
  ORDER_INFO, SOLDIER_ORDERS, orderCall, planOrder,
  type ArmySide, type OrderCall, type OrderPlan, type Post, type RosterEntry, type SoldierOrder, type SoldierRole,
} from './soldierOrders.ts'
export { SoldierOrdersHud, type WallHudHost, type WallHudView } from './soldierOrdersHud.ts'
export { GARRISON, Garrison, type Soldier } from './garrison.ts'
export { GarrisonVisuals, type Figure } from './garrisonVisuals.ts'
