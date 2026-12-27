// The four gates of one arena in the match's scene. They stand still: a frame does nothing for them.
import * as THREE from 'three'
import type { MapDef } from '../../game/map-defs.ts'
import { carveGate } from './carve.ts'
import { ARENAS, gateSites } from './plan.ts'
import { gateMaterial } from './stone.ts'

export class ArenaGates {
  readonly map: string
  readonly group = new THREE.Group()
  readonly triangles: number

  constructor(scene: THREE.Scene, def: MapDef, lite: boolean) {
    this.map = def.id
    this.group.name = 'arena-faction-gates'
    this.group.matrixAutoUpdate = false
    const arena = ARENAS[def.id]
    const sites = gateSites(def)
    let triangles = 0
    if (sites.length) {
      const material = gateMaterial()
      for (const site of sites) {
        const geometry = carveGate(site.faction, arena.x, arena.z, lite)
        triangles += geometry.getAttribute('position').count / 3
        // one mesh a gate, so that those behind the camera are not drawn
        const mesh = new THREE.Mesh(geometry, material)
        mesh.name = `arena-gate-${site.faction}`
        mesh.position.set(site.x, site.y, site.z)
        mesh.rotation.y = site.a + Math.PI
        mesh.scale.setScalar(arena.scale)
        mesh.updateMatrix()
        mesh.matrixAutoUpdate = false
        mesh.castShadow = mesh.receiveShadow = true
        this.group.add(mesh)
      }
    }
    this.triangles = triangles
    scene.add(this.group)
    this.group.updateMatrixWorld(true)
  }

  dispose(): void {
    this.group.removeFromParent()
    let material: THREE.Material | null = null
    for (const o of this.group.children) {
      const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      mesh.geometry.dispose()
      material = mesh.material
    }
    // (its two textures are the ground's)
    material?.dispose()
    this.group.clear()
  }
}
