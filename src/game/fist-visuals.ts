import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'
import { FIST } from './punch-fx.ts'
import type { WaterVisuals } from './water-visuals.ts'

// The player's bending fists (MASTER_PLAN 8.1): the solid parts that sit on the hands while
// punching. Earth: a shell of rough rock (the scanned rock texture) over each fist, longer along the
// forearm, growing in and shrinking away. Water: a wobbling skin of water round each fist (the water
// shader: fresnel edge, glint). Fire and Air are all particles (game.ts updateFists).
// Placed in the world each frame from the hand bones, so no scale fix-ups for the skinned model.

const _dir = new THREE.Vector3()
const _z = new THREE.Vector3(0, 0, 1)

export class FistVisuals {
  private readonly rocks: THREE.Mesh[] = []
  private readonly blobs: THREE.Object3D[] = []
  private time = 0

  constructor(scene: THREE.Scene, water: WaterVisuals) {
    const mat = rockMaterial()
    for (let i = 0; i < 2; i++) {
      const rock = new THREE.Mesh(rockGeometry(FIST.earth.radius, 11 + i * 7), mat)
      rock.castShadow = true
      rock.visible = false
      scene.add(rock)
      this.rocks.push(rock)
      const blob = water.shotLook('neutral', FIST.water.radius)
      blob.visible = false
      scene.add(blob)
      this.blobs.push(blob)
    }
  }

  /**
   * Show the element on both fists at `level` (0..1) for `element`. fists / elbows: world positions
   * of the left and right knuckles and elbows.
   */
  update(dt: number, element: ElementId, level: number, fl: THREE.Vector3, fr: THREE.Vector3, el: THREE.Vector3, er: THREE.Vector3): void {
    this.time += dt
    const rock = element === 'earth' && level > 0.02
    const water = element === 'water' && level > 0.02
    for (let i = 0; i < 2; i++) {
      const fist = i === 0 ? fl : fr
      const elbow = i === 0 ? el : er
      _dir.subVectors(fist, elbow).normalize()
      const r = this.rocks[i]
      r.visible = rock
      if (rock) {
        // over the back of the hand, reaching a little up the wrist; grows from nothing
        r.position.copy(fist).addScaledVector(_dir, -0.05)
        r.quaternion.setFromUnitVectors(_z, _dir)
        const k = level * level * (3 - 2 * level)
        r.scale.set(k, k, k * 1.4)
      }
      const b = this.blobs[i]
      b.visible = water
      if (water) {
        // a skin of water, always moving: it swells and slops round the fist
        b.position.copy(fist).addScaledVector(_dir, -0.03)
        const t = this.time * 9 + i * 2.1
        const k = level * (1 + 0.08 * Math.sin(t))
        b.scale.set(k * (1 + 0.1 * Math.sin(t * 1.3)), k * (1 + 0.1 * Math.cos(t * 0.9)), k * 1.25)
        b.quaternion.setFromUnitVectors(_z, _dir)
      }
    }
  }

  hide(): void {
    for (const r of this.rocks) r.visible = false
    for (const b of this.blobs) b.visible = false
  }
}
