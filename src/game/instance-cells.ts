// One instanced mesh over a whole field has one bound round the whole field: it is always in view, of the camera and of the
// sun, and every copy of it is drawn, also those behind you. Split into square cells it is drawn where one looks.
import * as THREE from 'three'

export const INSTANCE_CELL = {
  /** m a side: about as wide as a phone's sun shadow box (sun-shadow.ts), so a field is some twenty draw calls at most */
  size: 60,
  /** fewer copies than this are not worth a draw call each */
  least: 24,
} as const

/**
 * The same copies, one mesh per cell, with one geometry and one material between them. For copies that stand still: each
 * cell gets its bound here. The mesh handed in is not drawn any more (it comes back alone when there is nothing to split).
 */
export function splitInstances(mesh: THREE.InstancedMesh, size: number = INSTANCE_CELL.size): THREE.InstancedMesh[] {
  mesh.computeBoundingSphere()
  const from = mesh.instanceMatrix.array
  const cells = new Map<string, number[]>()
  for (let i = 0; i < mesh.count; i++) {
    const key = `${Math.floor(from[i * 16 + 12] / size)},${Math.floor(from[i * 16 + 14] / size)}`
    const cell = cells.get(key)
    if (cell) cell.push(i)
    else cells.set(key, [i])
  }
  if (mesh.count < INSTANCE_CELL.least || cells.size < 2) return [mesh]
  const color = mesh.instanceColor
  const out: THREE.InstancedMesh[] = []
  for (const list of cells.values()) {
    const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length)
    if (color) part.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3)
    list.forEach((i, to) => {
      for (let k = 0; k < 16; k++) part.instanceMatrix.array[to * 16 + k] = from[i * 16 + k]
      if (color) for (let k = 0; k < 3; k++) part.instanceColor!.array[to * 3 + k] = color.array[i * 3 + k]
    })
    part.name = mesh.name
    part.castShadow = mesh.castShadow
    part.receiveShadow = mesh.receiveShadow
    Object.assign(part.userData, mesh.userData)
    part.computeBoundingSphere()
    out.push(part)
  }
  mesh.dispose()
  return out
}
