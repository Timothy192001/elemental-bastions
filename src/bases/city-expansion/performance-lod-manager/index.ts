// Keeps the largest cities at 60 frames a second: see README.md. Import from here, never from a file inside.
import type * as THREE from 'three'
import { CityLodController } from './cityLodController.ts'
import { FrameBudgetMonitor, deviceBudget, type FrameBudgetOptions } from './frameBudgetMonitor.ts'

export * from './cityLodController.ts'
export * from './frameBudgetMonitor.ts'
export * from './instancedPropBatcher.ts'
export * from './tiers.ts'

export interface CityPerformance {
  readonly lod: CityLodController
  readonly monitor: FrameBudgetMonitor
  /** Once a frame, after the camera has moved. `dt`: the frame's whole time in seconds, not clamped. */
  update(dt: number, camera: THREE.Camera): void
  dispose(): void
}

/** The monitor and the controller joined: the tier the frames allow is the tier that is drawn. */
export function createCityPerformance(options: FrameBudgetOptions = deviceBudget()): CityPerformance {
  const monitor = new FrameBudgetMonitor(options)
  const lod = new CityLodController(monitor.tier)
  return {
    lod,
    monitor,
    update(dt, camera) {
      lod.setTier(monitor.frame(dt))
      lod.update(Math.min(0.1, Math.max(0, dt)), camera)
    },
    dispose: () => lod.dispose(),
  }
}
