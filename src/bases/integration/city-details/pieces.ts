// What the ten modules leave to the city itself, built from the shared surfaces of the theme kit (CD-1): the Arena's
// ring with its rails and the training ground's posts and dummies. One merged mesh per surface.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { applyThemeToCityGroup, markSurface, metricUVs, type CityThemeKit, type SurfaceId } from '../../city-details/theme-kits/index.ts'
import { zoneOf, type BaseLayout } from '../../layout/index.ts'

export function buildYardPieces(layout: BaseLayout, kit: CityThemeKit, shadows: boolean): THREE.Group {
  const parts = new Map<SurfaceId, THREE.BufferGeometry[]>()
  const add = (s: SurfaceId, g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0): void => {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    metricUVs(flat, s)
    flat.rotateY(yaw).translate(x, y, z)
    const list = parts.get(s)
    if (list) list.push(flat)
    else parts.set(s, [flat])
  }

  // Arena posts at the corners and two rails between them. The flat ring is part of the courtyard.
  const posts = new Set<string>()
  for (const s of layout.solids.filter((q) => q.id.startsWith('rail'))) {
    const [p, q] = s.area
    const [u, v] = [s.area[3], s.area[2]]
    const a = { x: (p.x + u.x) / 2, z: (p.z + u.z) / 2 }
    const b = { x: (q.x + v.x) / 2, z: (q.z + v.z) / 2 }
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const yaw = Math.atan2(b.x - a.x, b.z - a.z)
    for (const y of [0.55, 1.05]) add('timber', new THREE.CylinderGeometry(0.055, 0.055, len, 8).rotateX(Math.PI / 2), (a.x + b.x) / 2, y, (a.z + b.z) / 2, yaw)
    for (const e of [a, b, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }]) {
      const key = `${e.x.toFixed(1)}|${e.z.toFixed(1)}`
      if (posts.has(key)) continue
      posts.add(key)
      add('timber', new THREE.CylinderGeometry(0.1, 0.12, 1.25, 10), e.x, 0.62, e.z)
      add('metal', new THREE.CylinderGeometry(0.125, 0.125, 0.09, 10), e.x, 1.24, e.z)
      add('metal', new THREE.SphereGeometry(0.09, 10, 6), e.x, 1.33, e.z)
    }
  }

  // the dummies: a post in a stone foot, a padded trunk with arms out, a head, straps
  const inward = zoneOf(layout, 'training-ground').centre.x < 0 ? Math.PI / 2 : -Math.PI / 2
  for (const s of layout.solids.filter((q) => q.id.startsWith('dummy'))) {
    const x = (s.area[0].x + s.area[2].x) / 2
    const z = (s.area[0].z + s.area[2].z) / 2
    add('masonry', new THREE.CylinderGeometry(0.38, 0.44, 0.22, 10), x, 0.1, z)
    add('timber', new THREE.CylinderGeometry(0.07, 0.08, 1.2, 8), x, 0.7, z)
    add('timber', new THREE.CylinderGeometry(0.045, 0.045, 1.3, 8).rotateZ(Math.PI / 2), x, 1.42, z, inward)
    add('cloth', new THREE.CapsuleGeometry(0.24, 0.5, 5, 14).scale(1, 1, 0.8), x, 1.2, z, inward)
    add('cloth', new THREE.SphereGeometry(0.15, 14, 10).scale(0.95, 1.15, 0.95), x, 1.84, z)
    // Wooden mask with a slit visor and a raised, banded striking pad.
    add('timber', new THREE.BoxGeometry(0.26, 0.27, 0.08).translate(0, 0, 0.12), x, 1.83, z, inward)
    add('basalt', new THREE.BoxGeometry(0.21, 0.045, 0.03).translate(0, 0, 0.17), x, 1.86, z, inward)
    for (const [i, surface] of (['timber', 'metal', 'cloth'] as const).entries()) {
      const r = 0.155 - i * 0.046
      add(surface, new THREE.CylinderGeometry(r, r, 0.05, 12).rotateX(Math.PI / 2).translate(0, 0, 0.18 + i * 0.036), x, 1.2, z, inward)
    }
    for (const side of [-1, 1]) add('cloth', new THREE.CapsuleGeometry(0.075, 0.24, 4, 10).rotateZ(Math.PI / 2).translate(side * 0.42, 0, 0), x, 1.42, z, inward)
    for (const y of [1, 1.38]) add('metal', new THREE.TorusGeometry(0.245, 0.016, 6, 20).rotateX(Math.PI / 2).scale(1, 1, 0.82), x, y, z, inward)
  }

  const group = new THREE.Group()
  group.name = 'city-yards'
  for (const [surface, list] of parts) {
    const g = mergeGeometries(list)
    for (const one of list) one.dispose()
    const mesh = markSurface(new THREE.Mesh(g), surface)
    mesh.castShadow = shadows && surface !== 'paver'
    mesh.receiveShadow = true
    group.add(mesh)
  }
  applyThemeToCityGroup(group, kit)
  return group
}
