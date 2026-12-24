// A small tremble of the camera for heavy things that happen near it: trauma that dies away by itself (juiceConfig.ts
// `SHAKE`). It only ever turns the camera, by a degree and a half at the very most, so it can never push it into a wall,
// and with Reduce Motion (or Screen shake off) it does nothing at all.
import type * as THREE from 'three'
import { SHAKE, nearness } from './juiceConfig.ts'

/** What the player's settings say; asked every time, so a change counts at once. */
export interface ShakeSettings {
  reduceMotion: boolean
  screenShake: boolean
  /** 0..1 */
  shakeIntensity: number
}

const RAD = Math.PI / 180
const TAU = Math.PI * 2

/** Smooth, never past -1..1, and different for every `seed`. */
function sway(t: number, seed: number): number {
  return Math.sin(t * TAU * SHAKE.hz[0] + seed * 1.7) * 0.6 + Math.sin(t * TAU * SHAKE.hz[1] + seed * 4.3) * 0.4
}

export class CameraShakeController {
  private readonly camera: THREE.Camera
  private readonly settings: () => ShakeSettings
  private trauma = 0
  private tired = 0
  private level = 0
  private clock = 0
  private readonly was: THREE.Quaternion
  private readonly now: THREE.Quaternion
  private applied = false

  constructor(camera: THREE.Camera, settings: () => ShakeSettings) {
    this.camera = camera
    this.settings = settings
    this.was = camera.quaternion.clone()
    this.now = camera.quaternion.clone()
  }

  /** How much of a tremble the settings allow, 0..1. */
  private get allowed(): number {
    const s = this.settings()
    if (s.reduceMotion || !s.screenShake || !(s.shakeIntensity > 0)) return 0
    return Math.min(1, s.shakeIntensity)
  }

  /** A shock at a place in the world. Returns the trauma it added. */
  shock(amount: number, x: number, y: number, z: number, near: number, far: number): number {
    const p = this.camera.position
    return this.add(amount * nearness(Math.hypot(x - p.x, y - p.y, z - p.z), near, far))
  }

  add(amount: number): number {
    if (!(amount > 0) || !Number.isFinite(amount) || this.allowed === 0) return 0
    const a = Math.min(1, amount) / (1 + this.tired * SHAKE.tire)
    this.tired += a
    const before = this.trauma
    this.trauma = Math.min(SHAKE.most, Math.max(before, a) + Math.min(before, a) * SHAKE.stack)
    return this.trauma - before
  }

  /** Puts the camera back as it was: call it before the camera is placed. A camera somebody turned since is left alone. */
  remove(): void {
    if (this.applied && this.camera.quaternion.equals(this.now)) this.camera.quaternion.copy(this.was)
    this.applied = false
  }

  /** Once a frame, after the camera is placed, with the real time that passed (not slowed by a hit-stop). */
  apply(dt: number): void {
    this.remove()
    const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.25) : 0
    const k = this.allowed
    if (k === 0) return this.clear()
    this.trauma *= Math.exp(-SHAKE.damp * h)
    this.tired *= Math.exp(-SHAKE.rest * h)
    if (this.trauma < SHAKE.still) {
      this.trauma = this.level = 0
      return
    }
    const want = this.trauma * this.trauma
    this.level = Math.min(want, this.level + (want - this.level) * (1 - Math.exp(-SHAKE.rise * h)))
    this.clock = (this.clock + h) % 1000
    const a = this.level * k * RAD
    if (a === 0) return
    const { camera, clock } = this
    this.was.copy(camera.quaternion)
    camera.rotateX(sway(clock, 1) * SHAKE.pitch * a)
    camera.rotateY(sway(clock, 2) * SHAKE.yaw * a)
    camera.rotateZ(sway(clock, 3) * SHAKE.roll * a)
    this.now.copy(camera.quaternion)
    this.applied = true
  }

  clear(): void {
    this.remove()
    this.trauma = this.tired = this.level = 0
  }

  info(): { trauma: number; level: number; tired: number } {
    return { trauma: this.trauma, level: this.level, tired: this.tired }
  }
}
