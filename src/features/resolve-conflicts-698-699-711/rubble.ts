// PR #698 (blow-rubble), carried in this folder. The stones that fly off a blow of Stone's are broken rock: split faces, worn
// skin, flakes and crumbs, no two alike. They were one twenty-sided die at many sizes. Looks only: how many fly, where to and for
// how long is not touched. See README.md ("Broken rock").
import type * as THREE from 'three'
import { DebrisMesh } from '../combat-hit-sparks-debris/mesh.ts'
import { FRAGMENT, VERTEX, die, changed } from './rubble-shape.ts'

/** Before its first picture, so the one shader it has is made once and behind the loading screen, as before. */
export function breakUp(mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>): boolean {
  const { material, geometry } = mesh
  const vertex = changed(material.vertexShader, VERTEX)
  const fragment = changed(material.fragmentShader, FRAGMENT)
  if (!vertex || !fragment) return false
  const g = die()
  for (const name of ['aTint', 'aLook']) g.setAttribute(name, geometry.getAttribute(name))
  mesh.geometry = g
  geometry.dispose()
  material.vertexShader = vertex
  material.fragmentShader = fragment
  material.needsUpdate = true
  return true
}

/** Wraps `DebrisMesh.draw`; gives back a function that unwraps it. */
export const rubble = {
  mount(): () => void {
    const seen = new WeakSet<DebrisMesh>()
    const looks = DebrisMesh.prototype
    const { draw } = looks
    let live = true
    const drawn = function (this: DebrisMesh): void {
      if (live && !seen.has(this)) {
        seen.add(this)
        breakUp(this.mesh)
      }
      draw.call(this)
    }
    looks.draw = drawn
    return () => {
      live = false
      if (looks.draw === drawn) looks.draw = draw
    }
  },
}

