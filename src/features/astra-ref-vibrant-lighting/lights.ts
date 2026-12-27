import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'

export const tints = {
  flame: new THREE.Color(0xff8828),
  tide: new THREE.Color(0x45caff),
  stone: new THREE.Color(0xffc267),
  gale: new THREE.Color(0x7affcc),
}

export class Pulse {
  readonly light = new THREE.PointLight(0xffffff, 0, 6, 2)
  private age = 0
  private rise = 0
  private peak = 0
  private from = 0
  private tail = 0

  start(f: FactionId, peak: number, rise: number, tail: number): void {
    this.light.color.copy(tints[f])
    this.age = 0
    this.rise = rise
    this.tail = tail
    this.from = this.light.intensity
    this.peak = peak
    this.step(0)
  }

  /** Off the rear shoulder, clear of the cloth even when the body turns. */
  follow(at: THREE.Vector3, yaw: number): void {
    const x = Math.sin(yaw), z = Math.cos(yaw)
    this.light.position.set(at.x - x + 0.65 * z, at.y + 1.52, at.z - z - 0.65 * x)
  }

  step(dt: number): void {
    if (!this.peak) return
    this.age += dt
    if (this.age < this.rise) {
      const t = this.age / this.rise
      this.light.intensity = this.from + (this.peak - this.from) * t * (2 - t)
    } else {
      const left = Math.max(0, 1 - (this.age - this.rise) / this.tail)
      this.light.intensity = this.peak * left * left
      if (!left) this.peak = 0
    }
  }

  clear(): void {
    this.light.intensity = this.peak = 0
  }
}
