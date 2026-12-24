// The rules alone, with nothing of three.js behind them: for the server, a save and the tests.
export {
  CANNON_TIERS, SECOND_AMMO_TIER, TIERS, ammoAt, ammoFor, cannonOffer, loadAmmo, newArsenal, normalizeArsenal, upgradeCannon,
  type Arsenal, type CannonFit, type CannonOffer, type CannonTier, type TierSpec, type UpgradeRefusal, type UpgradeResult,
} from './cannonTiers.ts'
export { AMMO, AMMO_IDS, FACTION_AMMO, type AmmoEffects, type AmmoId, type AmmoSpec } from './elementalAmmoTypes.ts'
export {
  BATTERY, CannonBattery, layOn, muzzleOf, recoilAt, recoilOf,
  type BatteryHost, type Cannon, type CannonBlow, type CannonEvent, type CannonFoe, type CannonMount, type Recoil,
} from './cannonBattery.ts'
export { FEEL, feelOf, type CannonFeel } from './cannonFeel.ts'
