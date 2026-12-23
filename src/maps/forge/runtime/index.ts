// The Map Forge runtime: everything a game needs to play on an exported map. Depends only on three.js, so this folder
// can be copied into a game as it is.
export { loadMapForgeBundle, mountMapForgeBundle, type LoadOptions, type MapForgeMap, type MountOptions } from './loader.ts'
export { Heightfield, type MutableVec3 } from './heightfield.ts'
export { ColliderSet, clampToArena, collidersToCircles, insideArena, pushOut, type Circle, type CollisionOptions } from './colliders.ts'
export { createFog, mountEnvironment, sunDirection, type EnvironmentOptions, type MountedEnvironment } from './environment.ts'
export { ENVIRONMENT_PRESETS, type EnvironmentPresetId } from './environment-presets.ts'
export { assertManifest, manifestProblems } from './validate-manifest.ts'
export * from './types.ts'
