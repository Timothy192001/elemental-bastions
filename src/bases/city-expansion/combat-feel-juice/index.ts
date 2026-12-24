// Combat feel: a small tremble of the camera, ribbons behind hands and feet, sparks. `CombatFeelJuice` is all three behind
// one door; each also works by itself. See README.md.
import type * as THREE from 'three'
import { getSettings } from '../../../game/settings.ts'
import type { FactionId } from '../../core/index.ts'
import { CameraShakeController, type ShakeSettings } from './cameraShakeController.ts'
import { ElementalLimbTrails } from './elementalLimbTrails.ts'
import { ImpactSparksPool } from './impactSparksPool.ts'
import { IMPACTS, type ImpactKind, type JuiceTier } from './juiceConfig.ts'

export * from './juiceConfig.ts'
export * from './cameraShakeController.ts'
export * from './elementalLimbTrails.ts'
export * from './impactSparksPool.ts'

export interface Impact {
  x: number
  y: number
  z: number
  faction: FactionId
  /** The way the sparks fly (up if left out). */
  nx?: number
  ny?: number
  nz?: number
  /** How hard against the usual (1), at most 1.5. */
  power?: number
  ground?: number
  /** The player's own. */
  mine?: boolean
}

export interface CombatFeelOptions {
  tier?: JuiceTier
  /** Reduce Motion, Screen shake and Shake intensity: the game's own settings if left out. */
  settings?: () => ShakeSettings
}

export class CombatFeelJuice {
  readonly shake: CameraShakeController
  readonly trails: ElementalLimbTrails
  readonly sparks: ImpactSparksPool
  private readonly scene: THREE.Scene
  private readonly camera: THREE.Camera

  constructor(scene: THREE.Scene, camera: THREE.Camera, options: CombatFeelOptions = {}) {
    this.scene = scene
    this.camera = camera
    this.shake = new CameraShakeController(camera, options.settings ?? getSettings)
    this.trails = new ElementalLimbTrails(scene, options)
    this.sparks = new ImpactSparksPool(scene, options)
  }

  /** Something lands: sparks there, and for a cannon, a gate or a slam near the camera a tremble. */
  impact(kind: ImpactKind, at: Impact): void {
    const i = IMPACTS[kind]
    const power = Math.min(1.5, Math.max(0, at.power ?? 1))
    if (!(power > 0)) return
    if (i.shake > 0) this.shake.shock(i.shake * power, at.x, at.y, at.z, i.near, i.far)
    const p = this.camera.position
    if (Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) > i.seen) return
    this.sparks.burst({ ...at, count: i.sparks * Math.sqrt(power), size: i.size, speed: i.speed * Math.sqrt(power) })
  }

  /** Once a frame, after the limbs were fed, on the game's time (a hit-stop holds ribbons and sparks still too). */
  update(dt: number): void {
    this.trails.update(dt)
    this.sparks.update(dt)
  }

  setTier(tier: JuiceTier): void {
    this.trails.setTier(tier)
    this.sparks.setTier(tier)
  }

  /** How bright the day is, 0..1. */
  setLight(lit: number): void {
    this.trails.setLight(lit)
    this.sparks.setLight(lit)
  }

  /** Behind the loading screen: both programs compile, so the first blow does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer): Promise<void> {
    await Promise.all([this.trails.warm(renderer, this.scene, this.camera), this.sparks.warm(renderer, this.scene, this.camera)])
  }

  clear(): void {
    this.shake.clear()
    this.trails.clear()
    this.sparks.clear()
  }

  dispose(): void {
    this.shake.clear()
    this.trails.dispose()
    this.sparks.dispose()
  }
}
