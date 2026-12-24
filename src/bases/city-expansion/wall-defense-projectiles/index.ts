export { WALL_SHOTS, type WallShotKind, type WallShotSpec } from './ammo.ts'
export {
  PLUNGE, anglesFor, arcAt, cannonArc, elevationBonus, launchSpeed, layCannon, lookToGround, muzzleAt, reachOf, snapAim, solveArc, traceArc,
  type Arc, type ArcState, type CannonMount, type Mover, type Vec3, type World,
} from './plungingArcSolver.ts'
export { RECOIL, recoilPose, type RecoilPose } from './recoil.ts'
export { RampartAimReticle, RETICLE, type AimLook } from './rampartAimReticle.ts'
export { SplashBurstVfx, SPLASH } from './splashBurstVfx.ts'
export { CannonRecoilVfx, MUZZLE, type CannonParts } from './cannonRecoilVfx.ts'
export { WallFire, type Landing, type WallFireOptions } from './wallFire.ts'
export type { LookTier } from './looks.ts'
