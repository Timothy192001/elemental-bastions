// The giant city's performance manager: import from here, not from the files inside.
import { CityPerfManager, type CityLodGroupSpec, type CityLodHandle, type CityPerfOptions, type CityPerfStats } from './manager.ts'
import type { Camera } from 'three'

export {
  CityPerfManager,
  type CityLodGroupSpec, type CityLodHandle, type CityPerfOptions, type CityPerfStats, type InstancedGroupSpec, type KindStats, type ObjectGroupSpec, type SelfManagedGroupSpec,
} from './manager.ts'
export {
  CITY_BUDGETS, CITY_LOD_KINDS, KIND_RULES, QUALITY_STEPS,
  type CityBudget, type CityLodKind, type CityProfile, type LodLevel, type QualityStep,
} from './config.ts'
export { CityFrustum } from './frustum.ts'
export { InstanceBatcher, type BatchOptions } from './batcher.ts'
export { TextureMemoryTracker, textureBytes, type TextureUse } from './textures.ts'
export { FrameScaler } from './scaler.ts'
export { makeCityLevels, type CityPart, type CityShapes } from './levels.ts'

// One city is on screen at a time, so its kits need not be handed the manager: these speak to the one started last.
let current: CityPerfManager | null = null

/** Start the manager of the city now on screen; the one before it is disposed. Add its `root` to the scene. */
export function startCityPerf(options: CityPerfOptions): CityPerfManager {
  current?.dispose()
  current = new CityPerfManager(options)
  return current
}

/** Put districts, buildings, props, foliage or soldiers under the manager's care. */
export function registerCityLodGroup(spec: CityLodGroupSpec): CityLodHandle {
  if (!current) throw new Error('registerCityLodGroup: call startCityPerf first')
  return current.registerCityLodGroup(spec)
}

/** Null when no city is up. */
export function getCityPerfStats(): CityPerfStats | null {
  return current?.getCityPerfStats() ?? null
}

/** Once a frame, after the camera moved and before the scene is drawn. */
export function update(dt: number, camera?: Camera): void {
  current?.update(dt, camera)
}

export function dispose(): void {
  current?.dispose()
  current = null
}
