// Building blocks of the engines and the rubble: parts are merged by surface, so a whole moving piece is one draw call a
// surface, and every surface is a city theme kit's (timber, iron, cloth and masonry in the faction's own style).
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { metricUVs, type CityThemeKit, type SurfaceId } from '../../city-details/theme-kits/index.ts'
import type { FactionId } from '../../core/index.ts'

export type V3 = readonly [number, number, number]
export type Surface = Extract<SurfaceId, 'timber' | 'metal' | 'cloth' | 'masonry'> | 'glow' | 'crystal'

/** The light in an engine's trim: coals, frost, wind-glass, moss-light. */
export const GLOW: Readonly<Record<FactionId, number>> = { stone: 0x7fd848, flame: 0xff4a0c, gale: 0x7fe6d6, tide: 0x38b4f0 }

const V = new THREE.Vector3()
const W = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

export class Build {
  private readonly lists = new Map<Surface, THREE.BufferGeometry[]>()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  readonly low: boolean

  constructor(low: boolean) {
    this.low = low
  }

  /** `tint` multiplies the surface's own colour. */
  add(geo: THREE.BufferGeometry, surface: Surface, at: V3, turn: V3 | THREE.Quaternion = [0, 0, 0], tint = 1): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n)
    const list = this.lists.get(surface) ?? []
    this.lists.set(surface, list)
    metricUVs(g, surface === 'glow' || surface === 'crystal' ? 'metal' : surface)
    // no two boards show the same grain
    const uv = g.getAttribute('uv') as THREE.BufferAttribute
    const n = list.length
    if (surface !== 'cloth') for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + ((n * 0.382) % 1), uv.getY(i) + ((n * 0.618) % 1))
    const k = tint * (surface === 'timber' ? 0.88 + 0.24 * ((n * 0.754) % 1) : 1)
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(k), 3))
    if (Array.isArray(turn)) this.q.setFromEuler(this.e.set(turn[0], turn[1], turn[2]))
    else this.q.copy(turn as THREE.Quaternion)
    g.applyMatrix4(this.m.compose(V.set(at[0], at[1], at[2]), this.q, W.set(1, 1, 1)))
    list.push(g)
    return this
  }

  box(w: number, h: number, d: number, s: Surface, at: V3, turn?: V3, tint?: number): this {
    const r = Math.min(w, h, d) * 0.14
    return this.add(this.low || r < 0.006 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, r), s, at, turn, tint)
  }

  rod(r0: number, r1: number, h: number, s: Surface, at: V3, turn?: V3, sides = 12, tint?: number): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, this.low ? Math.max(5, sides >> 1) : sides), s, at, turn, tint)
  }

  /** A squared beam (or with `round` a pole) from `a` to `b`. */
  beam(a: V3, b: V3, wide: number, s: Surface = 'timber', deep = wide, round = false, tint?: number): this {
    V.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = V.length()
    const q = new THREE.Quaternion().setFromUnitVectors(UP, V.normalize())
    const g = round ? new THREE.CylinderGeometry(wide / 2, wide / 2, len, this.low ? 5 : 8) : this.low ? new THREE.BoxGeometry(wide, len, deep) : new RoundedBoxGeometry(wide, len, deep, 1, Math.min(wide, deep) * 0.14)
    return this.add(g, s, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], q, tint)
  }

  hoop(r: number, tube: number, s: Surface, at: V3, turn?: V3, tint?: number): this {
    return this.add(new THREE.TorusGeometry(r, tube, this.low ? 4 : 6, this.low ? 10 : 20), s, at, turn, tint)
  }

  /** A forged nail's head; left out on Low. */
  stud(r: number, at: V3, turn?: V3): this {
    return this.low ? this : this.add(new THREE.SphereGeometry(r, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), 'metal', at, turn, 1.15)
  }

  pair(put: (side: 1 | -1) => void): this {
    put(1)
    put(-1)
    return this
  }

  /** One mesh a surface, under `parent`; with `count`, instanced. */
  into(parent: THREE.Object3D, mats: EngineMaterials, name: string, count = 0): THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const [surface, list] of this.lists) {
      const g = mergeGeometries(list, false)
      if (!g) throw new Error(`${name}: parts do not merge`)
      for (const p of list) p.dispose()
      const mat = mats.of(surface)
      const mesh = count ? new THREE.InstancedMesh(g, mat, count) : new THREE.Mesh(g, mat)
      mesh.name = `${name}-${surface}`
      mesh.castShadow = surface !== 'glow'
      mesh.receiveShadow = true
      parent.add(mesh)
      out.push(mesh)
    }
    this.lists.clear()
    return out
  }
}

/** The kit's materials with vertex colours, plus the trim's own light. */
export class EngineMaterials {
  readonly kit: CityThemeKit
  readonly glow: THREE.MeshStandardMaterial
  /** Ice and wind-glass. */
  readonly crystal: THREE.MeshStandardMaterial

  constructor(kit: CityThemeKit) {
    this.kit = kit
    const c = GLOW[kit.faction]
    this.glow = new THREE.MeshStandardMaterial({ name: `${kit.faction}-siege-glow`, color: new THREE.Color(c).multiplyScalar(0.3), emissive: c, emissiveIntensity: 0.95, roughness: 0.4, vertexColors: true })
    this.crystal = new THREE.MeshStandardMaterial({ name: `${kit.faction}-siege-crystal`, color: 0x86bdd2, emissive: c, emissiveIntensity: 0.16, roughness: 0.12, flatShading: true, vertexColors: true })
  }

  of(s: Surface): THREE.MeshStandardMaterial {
    if (s === 'crystal') return this.crystal
    return s === 'glow' ? this.glow : this.kit.material(s, { vertexColors: true })
  }

  dispose(): void {
    this.glow.dispose()
    this.crystal.dispose()
  }
}

/** A hanging point of cloth, `w` along z at the top and `h` down. */
export function pennant(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, w / 2, 0, -h, 0, 0, 0, -w / 2]), 3))
  g.computeVertexNormals()
  return g
}

/** A field stone about `r` across its half: lumps, and flat faces where it split. */
export function boulder(r: number, seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let k = 0.95 + 0.08 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 - seed) + 0.05 * Math.sin(z * 5.3 + x * 2 + seed * 2)
    for (let c = 0; c < 5; c++) {
      const a = c * 2.4 + seed, h = Math.sin(c * 1.9 + seed * 0.7) * 0.8, f = Math.sqrt(1 - h * h)
      const d = x * Math.cos(a) * f + y * h + z * Math.sin(a) * f
      if (d * k > 0.8) k = 0.8 / d
    }
    p.setXYZ(i, x * k * r, y * k * r, z * k * r)
  }
  g.computeVertexNormals()
  return g
}

export const LIE = Math.PI / 2

/** A cart wheel of planks between iron, its axle along x and its middle at 0. */
export function wheel(low: boolean, r: number, thick: number): Build {
  const b = new Build(low)
  // (the boards and their seams are in the timber's own picture)
  b.add(new THREE.CylinderGeometry(r * 0.985, r * 0.985, thick, low ? 14 : 26), 'timber', [0, 0, 0], [0, 0, LIE])
  b.add(new THREE.CylinderGeometry(r, r, thick * 0.9, low ? 14 : 26, 1, true), 'metal', [0, 0, 0], [0, 0, LIE], 0.8)
  b.hoop(r * 0.985, 0.035, 'metal', [thick * 0.42, 0, 0], [0, LIE, 0], 0.8).hoop(r * 0.985, 0.035, 'metal', [-thick * 0.42, 0, 0], [0, LIE, 0], 0.8)
  b.rod(r * 0.27, r * 0.22, thick * 0.6, 'timber', [thick * 0.62, 0, 0], [0, 0, -LIE])
  b.rod(r * 0.13, r * 0.1, thick * 0.4, 'metal', [thick * 1.02, 0, 0], [0, 0, -LIE], 8)
  // the straps that hold the boards, across the grain
  for (const z of [-0.42, 0.42]) {
    b.box(0.03, r * 1.74, 0.09, 'metal', [thick * 0.51, 0, z * r], undefined, 0.9)
    for (const y of [-0.6, -0.2, 0.2, 0.6]) b.stud(0.028, [thick * 0.53, y * r, z * r], [0, 0, -LIE])
  }
  return b
}

/** Wheels as instances, which turn as their engine is moved over the ground. */
export class Wheels {
  private readonly meshes: THREE.InstancedMesh[]
  private readonly at: readonly V3[]
  private readonly r: number
  private turn = 0
  private readonly last = new THREE.Vector3()
  private known = false
  private readonly m = new THREE.Matrix4()
  private readonly e = new THREE.Euler()
  private readonly q = new THREE.Quaternion()

  constructor(parent: THREE.Object3D, mats: EngineMaterials, low: boolean, name: string, r: number, thick: number, at: readonly V3[]) {
    this.r = r
    this.at = at
    this.meshes = wheel(low, r, thick).into(parent, mats, name, at.length) as THREE.InstancedMesh[]
    this.place()
  }

  private place(): void {
    this.at.forEach(([x, y, z], i) => {
      // (the hub looks outward on both sides; each stands at its own turn)
      this.q.setFromEuler(this.e.set((x < 0 ? -1 : 1) * (this.turn + i * 0.7), x < 0 ? Math.PI : 0, 0, 'YXZ'))
      this.m.compose(V.set(x, y, z), this.q, W.set(1, 1, 1))
      for (const mesh of this.meshes) mesh.setMatrixAt(i, this.m)
    })
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
  }

  /** Roll by `metres` forward. */
  roll(metres: number): void {
    if (Math.abs(metres) < 1e-5) return
    this.turn = (this.turn + metres / this.r) % (Math.PI * 2)
    this.place()
  }

  /** Roll by how far `body` went forward since the last call (a jump of more than 2 m is a new place, not a drive). */
  follow(body: THREE.Object3D): void {
    body.updateWorldMatrix(true, false)
    V.setFromMatrixPosition(body.matrixWorld)
    if (this.known) {
      W.copy(V).sub(this.last)
      const e = body.matrixWorld.elements
      const forward = W.x * e[8] + W.y * e[9] + W.z * e[10]
      if (W.lengthSq() < 4) this.roll(forward)
    }
    this.known = true
    this.last.copy(V)
  }

  dispose(): void {
    for (const m of this.meshes) m.dispose()
  }
}

/** Triangles and draw calls under `root` (shadows not counted). */
export function costOf(root: THREE.Object3D): { triangles: number; calls: number } {
  let triangles = 0, calls = 0
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh || !m.visible) return
    const n = m.isInstancedMesh ? m.count : 1
    if (!n) return
    calls++
    triangles += ((m.geometry.index ?? m.geometry.getAttribute('position')).count / 3) * n
  })
  return { triangles, calls }
}

export function disposeMeshes(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh) return
    m.geometry.dispose()
    if (m.isInstancedMesh) m.dispose()
  })
}
