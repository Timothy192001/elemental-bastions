// Combat depth Step 18: the aura rim (D6 "Read"): a thin ring in the aura's colour on the ground round a fighter's
// feet. Pooled (no meshes made in a match), one draw call each, no shaders of its own (MeshBasicMaterial, the same
// program for every colour), nothing on the ground past `far`. Low tier: fewer rims.

import * as THREE from 'three'
import { AURA, type AuraKind } from './aura.ts'
import { surfaceAt } from './terrain.ts'

const RIM = {
  /** ring radii (m) round the feet, and its height over the ground */
  inner: 0.78,
  outer: 0.9,
  lift: 0.04,
  /** rims at most, per tier, and how far from the camera they show */
  pool: { low: 6, medium: 12, high: 16 } as Record<'low' | 'medium' | 'high', number>,
  far: 35,
  /** fades in its last second */
  fade: 1,
}

export class AuraRims {
  private rims: THREE.Mesh[] = []
  private mats: THREE.MeshBasicMaterial[] = []
  private used = 0
  private limit = RIM.pool.medium

  constructor(scene: THREE.Scene) {
    const geo = new THREE.RingGeometry(RIM.inner, RIM.outer, 32, 1)
    geo.rotateX(-Math.PI / 2)
    for (let i = 0; i < RIM.pool.high; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })
      const m = new THREE.Mesh(geo, mat)
      m.visible = false
      m.renderOrder = 3
      m.frustumCulled = false
      scene.add(m)
      this.rims.push(m)
      this.mats.push(mat)
    }
  }

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.limit = RIM.pool[tier]
  }

  /** Each frame: begin, add every fighter with an aura (nearest first is best), end. */
  begin(): void {
    this.used = 0
  }

  add(x: number, z: number, kind: AuraKind, left: number, camDist: number): void {
    if (this.used >= this.limit || camDist > RIM.far) return
    const m = this.rims[this.used]
    const mat = this.mats[this.used]
    this.used++
    m.position.set(x, surfaceAt(x, z) + RIM.lift, z)
    mat.color.setHex(AURA.colour[kind])
    mat.opacity = 0.85 * Math.min(1, left / RIM.fade)
    m.visible = true
  }

  end(): void {
    for (let i = this.used; i < this.rims.length; i++) this.rims[i].visible = false
  }

  clear(): void {
    this.used = 0
    this.end()
  }

  info(): { shown: number; limit: number } {
    return { shown: this.used, limit: this.limit }
  }
}
