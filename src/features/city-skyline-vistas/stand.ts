// Puts a vista up in a scene, and takes it down again. The scenes have hills of their own that are the same for every
// faction, in three rings: the nearest stays as the middle ground, the two behind it make room for the vista.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/types.ts'
import { Vista, skyOf } from './vista.ts'

/** The far rings of plain hills in a scene: the city's (`sky.ts`) and the arenas' (`skyline.ts`, mountains or canyon). */
export function plainHills(scene: THREE.Object3D): THREE.Mesh[] {
  const rings: { mesh: THREE.Mesh; far: number }[] = []
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material)) return
    if (mesh.material.name !== 'city-hills' && mesh.material.customProgramCacheKey() !== 'eb-far-surface') return
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    rings.push({ mesh, far: mesh.geometry.boundingSphere!.radius })
  })
  return rings.sort((a, b) => a.far - b.far).slice(1).map((r) => r.mesh)
}

export class Stand {
  readonly vista: Vista
  private readonly scene: THREE.Scene
  private hills: THREE.Mesh[] = []

  private constructor(scene: THREE.Scene, vista: Vista) {
    this.scene = scene
    this.vista = vista
    scene.add(vista.group)
    this.clearHills()
  }

  /** Null when the scene has no sky or fog of the game's to stand before. */
  static in(scene: THREE.Scene, faction: FactionId, clear?: number): Stand | null {
    const sky = skyOf(scene)
    return sky && scene.fog && new Stand(scene, new Vista(sky, scene.fog.color, faction, clear))
  }

  /** Again after the scene has been built anew. */
  clearHills(): void {
    this.showHills()
    this.hills = plainHills(this.scene).filter((m) => m.visible)
    for (const m of this.hills) m.visible = false
  }

  private showHills(): void {
    for (const m of this.hills) m.visible = true
    this.hills.length = 0
  }

  dispose(): void {
    this.showHills()
    this.vista.dispose()
  }
}
