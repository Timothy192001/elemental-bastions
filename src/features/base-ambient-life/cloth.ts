// The banners that hang in every second arch of the yard's walls (walls-gates-towers) were cut with stiff folds: here the
// wind gets into them. No cloth is added: each corner of theirs is told how far under its pole it hangs, and the
// graphics card does the rest. (The other arches and the gate have moving cloth from other features.)
import * as THREE from 'three'
import { SWAY_GLSL } from './rules.ts'

/** The yard inside the walls, in which a banner has to hang to be one of ours. */
export interface Inside { minX: number; maxX: number; minZ: number; maxZ: number }

const PANEL = { height: [1.2, 4], width: [0.7, 2], edge: 0.6, near: 0.12 } as const

/** For every corner of a mesh of wall cloth: the way its banner faces (x, z), metres under the pole, a number of its own.
 *  All 0 for what is no banner on the yard side. Also how many banners were found. */
export function hangOf(geometry: THREE.BufferGeometry, inside: Inside): { hang: Float32Array; banners: number } {
  const { position, normal } = geometry.attributes
  const n = position.count
  const boss = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => {
    while (boss[i] !== i) i = boss[i] = boss[boss[i]]
    return i
  }
  // corners at the same place belong together, and so do those of a triangle
  const seen = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(position.getX(i) * 500)},${Math.round(position.getY(i) * 500)},${Math.round(position.getZ(i) * 500)}`
    const first = seen.get(key)
    if (first === undefined) seen.set(key, i)
    else boss[find(i)] = find(first)
  }
  const { index } = geometry
  const corners = index ? index.count : n
  const at = (k: number): number => (index ? index.getX(k) : k)
  for (let k = 0; k + 2 < corners; k += 3) {
    boss[find(at(k + 1))] = find(at(k))
    boss[find(at(k + 2))] = find(at(k))
  }
  interface Piece { box: THREE.Box3; nx: number; nz: number }
  const pieces = new Map<number, Piece>()
  const v = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    const id = find(i)
    let p = pieces.get(id)
    if (!p) pieces.set(id, (p = { box: new THREE.Box3(), nx: 0, nz: 0 }))
    p.box.expandByPoint(v.fromBufferAttribute(position, i))
    p.nx += normal.getX(i)
    p.nz += normal.getZ(i)
  }
  const banners = [...pieces.values()].filter(({ box, nx, nz }) => {
    const { min, max } = box
    const high = max.y - min.y
    const wide = Math.hypot(max.x - min.x, max.z - min.z)
    const x = (min.x + max.x) / 2
    const z = (min.z + max.z) / 2
    return high > PANEL.height[0] && high < PANEL.height[1] && wide > PANEL.width[0] && wide < PANEL.width[1] &&
      Math.hypot(nx, nz) > 1 && x * nx + z * nz < 0 &&
      x > inside.minX - PANEL.edge && x < inside.maxX + PANEL.edge && z > inside.minZ - PANEL.edge && z < inside.maxZ + PANEL.edge
  })
  const hang = new Float32Array(n * 4)
  // (an emblem is sewn on: small pieces of its own, just before the cloth)
  const whose = new Map<number, Piece | null>()
  const reach = new THREE.Box3()
  for (const [id, p] of pieces) whose.set(id, banners.find((b) => reach.copy(b.box).expandByScalar(PANEL.near).containsBox(p.box)) ?? null)
  for (let i = 0; i < n; i++) {
    const b = whose.get(find(i))
    if (!b) continue
    const long = Math.hypot(b.nx, b.nz)
    const phase = (b.box.min.x * 1.7 + b.box.min.z * 2.3) % (Math.PI * 2)
    hang.set([b.nx / long, b.nz / long, Math.max(0, b.box.max.y - position.getY(i)), phase], i * 4)
  }
  return { hang, banners: banners.length }
}

/** Lets the wall cloth under `walls` sway on the clock `time`. Returns how many banners, and what undoes it; null if there are none. */
export function swayWalls(walls: THREE.Object3D, inside: Inside, time: THREE.IUniform<number>): { banners: number; off: () => void } | null {
  const undo: (() => void)[] = []
  let banners = 0
  walls.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material) || o.material.name !== 'fort-cloth') return
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    const found = hangOf(mesh.geometry, inside)
    if (!found.banners) return
    banners += found.banners
    const plain = mesh.material
    // the original is shared with the Giant City's walls, and a copy forgets what others have put into its shader
    const cloth = plain.clone()
    const before = plain.onBeforeCompile
    const key = plain.customProgramCacheKey
    cloth.onBeforeCompile = (s, renderer) => {
      before.call(plain, s, renderer)
      s.uniforms.uHang = time
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SWAY_GLSL}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec2 ebalOut = ebalSway();\nobjectNormal.y += ebalOut.y * dot(objectNormal.xz, aHang.xy);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xz += aHang.xy * ebalOut.x;')
    }
    cloth.customProgramCacheKey = () => `${key.call(plain)}|eb-ambient-hang`
    mesh.geometry.setAttribute('aHang', new THREE.BufferAttribute(found.hang, 4))
    mesh.material = cloth
    undo.push(() => {
      if (mesh.material === cloth) mesh.material = plain
      cloth.dispose()
    })
  })
  return banners ? { banners, off: () => { for (const f of undo.splice(0)) f() } } : null
}
