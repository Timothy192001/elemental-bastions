// The trenches' own soil and boards (siege-bf-trench-lines) in the colours of earth and weathered wood. Its meshes are found by
// name and given back as they were; what is not there is left out.
import * as THREE from 'three'
import { rockMaterial } from '../../game/earth-visuals.ts'
import { earthen } from './rules.ts'

/** A clod: round, lumpy, its underside flat enough to lie. */
export function clod(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const { x, y, z } = v
    const lump = 0.12 * Math.sin(x * 3.1 + 1.7) * Math.sin(y * 2.7 + z * 2.3) + 0.17 * Math.sin(x * 6.3 + z * 4.9) * Math.sin(z * 6.1 - x * 3.7 + 0.8) + 0.09 * Math.sin(x * 11.1 + y * 8.7) * Math.sin(z * 10.3 + 2.1)
    v.multiplyScalar(0.92 + lump)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  // (three.js splits this shape at every edge: a lump is smooth where its corners meet)
  const n = new Float32Array(p.count * 3)
  const at = new Map<string, THREE.Vector3>()
  g.computeVertexNormals()
  const flat = g.getAttribute('normal')
  const key = (i: number): string => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`
  for (let i = 0; i < p.count; i++) {
    const k = key(i)
    const sum = at.get(k)
    if (sum) sum.add(v.fromBufferAttribute(flat, i))
    else at.set(k, new THREE.Vector3().fromBufferAttribute(flat, i))
  }
  for (let i = 0; i < p.count; i++) v.copy(at.get(key(i))!).normalize().toArray(n, i * 3)
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3))
  return g
}

/** The dyes of #653 are strong and red; these factors (linear) bring them to damp soil and grey, weathered boards. */
export const SOIL = [1.15, 2.3, 3.5] as const
export const BOARDS = [0.62, 0.86, 1.05] as const

/** Gives back what puts everything as it was. */
export function dress(scene: THREE.Scene, root: THREE.Object3D): () => void {
  const undo: (() => void)[] = []
  const heaps = root.getObjectByName('Spoil heaps')
  if (heaps instanceof THREE.InstancedMesh) {
    const { geometry, material } = heaps
    const { map, normalMap } = rockMaterial()
    const soil = new THREE.MeshStandardMaterial({ name: 'siege-trench-soil', map, normalMap, roughness: 1, metalness: 0 })
    soil.color.setRGB(SOIL[0], SOIL[1], SOIL[2])
    const lump = clod()
    heaps.geometry = lump
    heaps.material = soil
    undo.push(() => {
      heaps.geometry = geometry
      heaps.material = material
      lump.dispose()
      soil.dispose()
    })
  }
  const boards = root.getObjectByName('Boards and posts')
  const wood = boards instanceof THREE.InstancedMesh ? (boards.material as THREE.MeshLambertMaterial) : null
  if (wood?.color) {
    const was = wood.color.clone()
    wood.color.setRGB(BOARDS[0], BOARDS[1], BOARDS[2])
    undo.push(() => void wood.color.copy(was))
  }
  // (the dug ground is the trenches' own copy: it goes with them)
  for (const o of scene.getObjectByName('ground')?.children ?? []) {
    if (!(o instanceof THREE.Mesh) || !(o.material as THREE.Material).vertexColors) continue
    const dye = o.geometry.getAttribute('color') as THREE.BufferAttribute | undefined
    if (dye?.itemSize !== 3) continue
    for (let i = 0; i < dye.array.length; i += 3) earthen(dye.array, i)
    dye.needsUpdate = true
  }
  return () => undo.forEach((f) => f())
}
