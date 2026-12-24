// The site of a city that was already built, read off its meshes: for kits that keep no height plan.
import * as THREE from 'three'
import { CELL, HeightMap, type CitySite } from './site.ts'

const see = (m: THREE.Material | THREE.Material[]): boolean => {
  const all = Array.isArray(m) ? m : [m]
  // Smoke, mist and clouds are drawn see-through: a camera may pass them.
  return all.some((x) => x.visible && !x.transparent)
}

/**
 * `root` must stand unmoved at 0, 0, 0. Anything see-through is left out. `ground`: metres that count as open ground
 * when the city's width is measured, so a wide field round it does not count as city.
 */
export function siteFromObject(root: THREE.Object3D, ground = 2.5): CitySite {
  root.updateMatrixWorld(true)
  const boxes: number[] = []
  const v = new THREE.Vector3()
  const m = new THREE.Matrix4()
  const box = new THREE.Box3()
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const add = (minX: number, minZ: number, maxX: number, maxZ: number, y: number): void => {
    if (y > 0.5 && Number.isFinite(minX + minZ + maxX + maxZ + y)) boxes.push(minX, minZ, maxX, maxZ, y)
  }

  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !see(o.material as THREE.Material | THREE.Material[])) return
    const geo = o.geometry as THREE.BufferGeometry
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!pos) return
    if (o instanceof THREE.InstancedMesh) {
      if (!geo.boundingBox) geo.computeBoundingBox()
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m)
        box.copy(geo.boundingBox!).applyMatrix4(m.premultiply(o.matrixWorld))
        add(box.min.x, box.min.z, box.max.x, box.max.z, box.max.y)
      }
      return
    }
    const index = geo.index
    const count = index ? index.count : pos.count
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld)
      v.copy(p[0]).max(p[1]).max(p[2])
      add(Math.min(p[0].x, p[1].x, p[2].x), Math.min(p[0].z, p[1].z, p[2].z), v.x, v.z, v.y)
    }
  })

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (let i = 0; i < boxes.length; i += 5) {
    if (boxes[i + 4] < ground) continue
    minX = Math.min(minX, boxes[i])
    minZ = Math.min(minZ, boxes[i + 1])
    maxX = Math.max(maxX, boxes[i + 2])
    maxZ = Math.max(maxZ, boxes[i + 3])
  }
  if (minX > maxX) return { x: 0, z: 0, half: 20, front: 20, top: 0, ceiling: () => 0 }
  const x = (minX + maxX) / 2
  const z = (minZ + maxZ) / 2
  const half = Math.max(maxX - minX, maxZ - minZ, 24) / 2
  const map = new HeightMap(x, z, Math.min(half, 400) + CELL * 3)
  for (let i = 0; i < boxes.length; i += 5) map.rect(boxes[i], boxes[i + 1], boxes[i + 2], boxes[i + 3], boxes[i + 4])
  return { x, z, half, front: maxZ, top: map.top(), ceiling: (a, b) => map.near(a, b) }
}
