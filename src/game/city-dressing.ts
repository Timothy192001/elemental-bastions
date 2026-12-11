// Look plan Step 73: draws the cities' lived-in props (`city-props.ts` places them): barrels, crates, carts,
// racks of wooden practice weapons, market stalls, bamboo fences, washing lines and one stretch of scaffolding.
// One instanced mesh per kind for all four cities (and one for the stalls' cloth, in each city's colour).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { ElementId } from './elements.ts'
import { PROP_KINDS, type PropKind, type PropSpot } from './city-props.ts'

/** The stalls' awning cloth per city. */
export const STALL_CLOTH: Record<ElementId, number> = { earth: 0x58803e, fire: 0x8e2c1c, air: 0xe08c34, water: 0x2d5f98 }

const WOOD = 0x6e5034
const WOOD_LIGHT = 0x9c7b52
const IRON = 0x2e2c2a

function col(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g
  const c = new THREE.Color(hex)
  const n = ng.getAttribute('position').count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
  ng.setAttribute('color', new THREE.BufferAttribute(a, 3))
  ng.deleteAttribute('uv')
  return ng
}
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0) =>
  col(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), hex)
const cy = (r0: number, r1: number, h: number, x: number, y: number, z: number, hex: number, seg = 8) =>
  col(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), hex)

function shape(kind: PropKind): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = []
  switch (kind) {
    case 'barrel':
      p.push(cy(0.34, 0.3, 0.9, 0, 0.45, 0, WOOD, 10), cy(0.36, 0.36, 0.07, 0, 0.2, 0, IRON, 10), cy(0.36, 0.36, 0.07, 0, 0.7, 0, IRON, 10))
      p.push(cy(0.3, 0.27, 0.8, 0.72, 0.4, 0.15, WOOD, 10), cy(0.32, 0.32, 0.06, 0.72, 0.6, 0.15, IRON, 10))
      break
    case 'crate':
      p.push(bx(0.8, 0.7, 0.8, 0, 0.35, 0, WOOD_LIGHT), bx(0.82, 0.08, 0.82, 0, 0.66, 0, WOOD))
      p.push(bx(0.7, 0.6, 0.7, 0.85, 0.3, -0.1, WOOD_LIGHT, 0.3), bx(0.6, 0.5, 0.6, 0.1, 0.95, 0.05, WOOD_LIGHT, 0.5))
      break
    case 'cart': {
      p.push(bx(1.3, 0.12, 2.2, 0, 0.75, 0, WOOD), bx(1.3, 0.4, 0.08, 0, 0.98, 1.06, WOOD), bx(1.3, 0.4, 0.08, 0, 0.98, -1.06, WOOD))
      for (const s of [-1, 1]) {
        p.push(bx(0.08, 0.4, 2.2, s * 0.62, 0.98, 0, WOOD))
        const w = new THREE.CylinderGeometry(0.55, 0.55, 0.1, 14).rotateZ(Math.PI / 2).translate(s * 0.75, 0.55, -0.2)
        p.push(col(w, 0x4a3524), col(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 8).rotateZ(Math.PI / 2).translate(s * 0.77, 0.55, -0.2), IRON))
        // shafts resting on the ground in front
        p.push(col(new THREE.BoxGeometry(0.08, 0.08, 1.9).rotateX(-0.36).translate(s * 0.45, 0.42, 1.85), WOOD))
      }
      // a load of sacks
      p.push(cy(0.3, 0.34, 0.5, -0.25, 1.05, -0.4, 0xc8b48a, 7), cy(0.28, 0.32, 0.5, 0.3, 1.05, 0.2, 0xb8a47a, 7))
      break
    }
    case 'rack':
      for (const s of [-1, 1]) p.push(bx(0.12, 1.6, 0.12, s * 0.9, 0.8, 0, WOOD))
      p.push(bx(1.95, 0.1, 0.14, 0, 1.45, 0, WOOD), bx(1.95, 0.1, 0.14, 0, 0.35, 0.18, WOOD))
      // wooden practice swords and staffs leaning on the bar
      for (let k = 0; k < 6; k++) {
        const x = -0.7 + k * 0.28
        p.push(col(new THREE.BoxGeometry(0.05, k % 3 === 2 ? 1.7 : 1.15, 0.035).rotateX(-0.18).translate(x, k % 3 === 2 ? 0.86 : 0.6, 0.12), k % 3 === 2 ? 0x8a6a40 : 0xb89a6a))
      }
      break
    case 'stall':
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push(bx(0.1, sz < 0 ? 2.3 : 2.0, 0.1, sx * 1.2, sz < 0 ? 1.15 : 1.0, sz * 0.8, WOOD))
      p.push(bx(2.3, 0.08, 1.2, 0, 0.85, -0.2, WOOD_LIGHT), bx(2.3, 0.75, 0.06, 0, 0.45, -0.8, WOOD))
      // goods on the counter: baskets and pots
      for (let k = 0; k < 4; k++) p.push(cy(0.2, 0.15, 0.22, -0.8 + k * 0.52, 1.0, -0.25, [0xa8743a, 0x6e7a3a, 0xc9a06a, 0x8a4a2a][k], 7))
      break
    case 'fence':
      for (let k = 0; k < 9; k++) p.push(cy(0.045, 0.05, 1.35 + (k % 2) * 0.12, -1.6 + k * 0.4, 0.7, 0, 0x9c9a56, 5))
      p.push(bx(3.4, 0.06, 0.06, 0, 0.45, 0.05, 0x7c7a3e), bx(3.4, 0.06, 0.06, 0, 1.05, 0.05, 0x7c7a3e))
      break
    case 'laundry': {
      for (const s of [-1, 1]) p.push(cy(0.05, 0.06, 2.1, s * 1.6, 1.05, 0, WOOD, 6))
      p.push(col(new THREE.CylinderGeometry(0.012, 0.012, 3.2, 3).rotateZ(Math.PI / 2).translate(0, 1.95, 0), 0xd8d0c0))
      const hues = [0xeee8dc, 0x2f3f6e, 0xd8c8a4, 0x9a3a2a]
      for (let k = 0; k < 4; k++) p.push(bx(0.5 + (k % 2) * 0.2, 0.7 - (k % 3) * 0.12, 0.02, -1.1 + k * 0.72, 1.6 - (k % 3) * 0.06, 0, hues[k]))
      break
    }
    case 'scaffold':
      for (let i = 0; i < 4; i++) for (const z of [0, 1.1]) p.push(cy(0.06, 0.07, 7.5, -3 + i * 2, 3.75, z, WOOD, 5))
      for (const y of [2.6, 5.2]) {
        p.push(bx(6.4, 0.08, 1.3, 0, y, 0.55, WOOD_LIGHT))
        p.push(bx(6.2, 0.06, 0.06, 0, y + 0.9, 1.15, WOOD))
      }
      p.push(col(new THREE.BoxGeometry(0.06, 0.06, 8.5).rotateX(Math.PI / 2 - 0.32).rotateY(Math.PI / 2).translate(0, 3.9, 1.15), WOOD))
      // a ladder up the front
      for (const s of [-1, 1]) p.push(col(new THREE.BoxGeometry(0.06, 5.4, 0.06).rotateX(0.2).translate(2.3 + s * 0.22, 2.6, 1.7), WOOD))
      for (let k = 0; k < 9; k++) p.push(bx(0.44, 0.04, 0.05, 2.3, 0.4 + k * 0.55, 2.13 - k * 0.11, WOOD))
      break
  }
  return mergeGeometries(p) as THREE.BufferGeometry
}

function stallCloth(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2.8, 1.9, 4, 2)
  g.rotateX(-Math.PI / 2 + 0.2)
  g.translate(0, 2.2, 0)
  return g
}

/** Draw every city's props: `cities` gives each city's world offset, floor height and its spots. */
export function buildCityProps(scene: THREE.Scene, cities: { id: ElementId; x: number; y: number; z: number; spots: PropSpot[] }[]): void {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pos = new THREE.Vector3()
  const sc = new THREE.Vector3()
  const c = new THREE.Color()
  const add = (mesh: THREE.InstancedMesh, shadow: boolean) => {
    mesh.computeBoundingSphere()
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.userData.onTerrain = true
    scene.add(mesh)
  }
  for (const kind of PROP_KINDS) {
    const list = cities.flatMap((city) => city.spots.filter((s) => s.kind === kind).map((s) => ({ s, city })))
    if (list.length === 0) continue
    const mesh = new THREE.InstancedMesh(shape(kind), mat, list.length)
    list.forEach(({ s, city }, i) => {
      q.setFromAxisAngle(up, s.a)
      const k = kind === 'scaffold' ? 1 : 0.92 + s.v * 0.16
      m.compose(pos.set(city.x + s.x, city.y, city.z + s.z), q, sc.set(k, k, k))
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, c.setScalar(0.88 + s.v * 0.2))
    })
    add(mesh, kind !== 'laundry' && kind !== 'fence')
  }
  const stalls = cities.flatMap((city) => city.spots.filter((s) => s.kind === 'stall').map((s) => ({ s, city })))
  if (stalls.length > 0) {
    const cloth = new THREE.InstancedMesh(stallCloth(), new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), stalls.length)
    stalls.forEach(({ s, city }, i) => {
      q.setFromAxisAngle(up, s.a)
      const k = 0.92 + s.v * 0.16
      m.compose(pos.set(city.x + s.x, city.y, city.z + s.z), q, sc.set(k, k, k))
      cloth.setMatrixAt(i, m)
      cloth.setColorAt(i, c.setHex(STALL_CLOTH[city.id]).multiplyScalar(0.9 + s.v * 0.2))
    })
    add(cloth, true)
  }
}
