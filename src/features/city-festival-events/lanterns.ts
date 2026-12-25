// Paper lanterns, hung on cords over the plaza and let go over the city: all of them one instanced draw call. The poles,
// cords and paper flags are a second one. The lanterns shine by their own colour; there is no light more in the scene, for
// that would compile every material of the city again.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { SKY, type FestLook } from './looks.ts'
import { Pieces, withoutSlivers } from './parts.ts'
import { SITE, cordAt, type Layout } from './site.ts'

/** One lantern, a metre wide and high, hanging from its top (y 0). */
export function lanternShape(): THREE.BufferGeometry {
  const ribs = 6
  const rim: THREE.Vector2[] = []
  for (let i = 0; i <= ribs; i++) {
    const v = i / ribs
    rim.push(new THREE.Vector2(0.24 + 0.26 * Math.pow(Math.sin(v * Math.PI), 0.75), -0.94 + 0.88 * v))
  }
  const p = new Pieces()
  // brightest where the flame is, a little under the middle; darker at every other rib
  p.add(new THREE.LatheGeometry(rim, 10), 0xffffff, (_x, y) => 0.62 + 0.75 * Math.exp(-(((y + 0.6) / 0.24) ** 2)))
  p.add(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 10).translate(0, -0.04, 0), 0x241811)
  p.add(new THREE.CylinderGeometry(0.25, 0.22, 0.07, 10).translate(0, -0.96, 0), 0x241811)
  p.add(new THREE.CylinderGeometry(0.03, 0.05, 0.3, 4).translate(0, -1.13, 0), 0xc9912f)
  return withoutSlivers(p.merge())
}

interface Hung { x: number; y: number; z: number; salt: number }
interface Loose { a: number; r: number; rise: number; from: number; salt: number }

const UP = new THREE.Vector3(0, 1, 0)

export class Lanterns {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly cords: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly look: FestLook
  private readonly most: number
  private readonly loose: Loose[]
  private hung: Hung[] = []
  private time = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly tilt = new THREE.Euler()
  private readonly at = new THREE.Vector3()
  private readonly size = new THREE.Vector3()

  constructor(look: FestLook, seed: number, most: { hung: number; sky: number }, shadows: boolean) {
    this.look = look
    this.most = most.hung
    const rnd = makeRng(seed * 577 + 3)
    this.loose = Array.from({ length: most.sky }, (_, i) => ({
      a: ((i + rnd()) / most.sky) * Math.PI * 2, r: SKY.near + (SKY.far - SKY.near) * Math.sqrt(rnd()),
      rise: SKY.rise[0] + (SKY.rise[1] - SKY.rise[0]) * rnd(), from: rnd(), salt: rnd() * 6.283,
    }))
    const n = most.sky + most.hung
    this.mesh = new THREE.InstancedMesh(lanternShape(), new THREE.MeshBasicMaterial({ vertexColors: true, name: 'festival-lantern' }), n)
    this.mesh.name = 'festival-lanterns'
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    const c = new THREE.Color()
    // (a little over white: paper with a flame behind it is brighter than any wall)
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.setHex(look.lanterns[i % 3 === 2 ? 1 : 0]).multiplyScalar(1.35))
    this.cords = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, name: 'festival-cords' }))
    this.cords.name = 'festival-cords'
    this.cords.castShadow = shadows
  }

  /** Other ground: the cords are strung anew. */
  string(l: Layout, dark: number, metal: number): void {
    const p = new Pieces()
    const h = SITE.poleHeight
    for (const { x, z } of l.poles) {
      p.add(new THREE.CylinderGeometry(0.055, 0.085, h, 7).translate(x, h / 2, z), dark)
      p.add(new THREE.CylinderGeometry(0.17, SITE.pole, 0.34, 8).translate(x, 0.17, z), dark)
      p.add(new THREE.ConeGeometry(0.1, 0.3, 7).translate(x, h + 0.15, z), metal)
      p.add(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 7).translate(x, h - 0.12, z), metal)
    }
    const long = l.spans.map(([a, b]) => Math.hypot(l.poles[a].x - l.poles[b].x, l.poles[a].z - l.poles[b].z))
    const all = long.reduce((n, d) => n + d, 0)
    this.hung = []
    const a = { x: 0, y: 0, z: 0 }
    const b = { x: 0, y: 0, z: 0 }
    const e = new THREE.Vector3()
    l.spans.forEach(([i, j], k) => {
      const [from, to] = [l.poles[i], l.poles[j]]
      const steps = 14
      for (let s = 0; s < steps; s++) {
        cordAt(from, to, s / steps, a)
        cordAt(from, to, (s + 1) / steps, b)
        e.set(b.x - a.x, b.y - a.y, b.z - a.z)
        const g = new THREE.CylinderGeometry(0.018, 0.018, e.length(), 3, 1, true)
        g.applyQuaternion(this.q.setFromUnitVectors(UP, e.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
        p.add(g, dark)
        // a paper flag on every stretch, by turns in the faction's colours
        const w = 0.13
        const [ux, uz] = [((to.x - from.x) / long[k]) * w, ((to.z - from.z) / long[k]) * w]
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const mz = (a.z + b.z) / 2
        const flag = new THREE.BufferGeometry()
        flag.setAttribute('position', new THREE.BufferAttribute(new Float32Array([mx - ux, my, mz - uz, mx, my - 0.34, mz, mx + ux, my, mz + uz]), 3))
        flag.computeVertexNormals()
        flag.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2))
        p.add(flag, this.look.paper[(s + k) % 3])
      }
      // as many as its length is worth
      const n = Math.max(1, Math.floor((this.most * long[k]) / all))
      for (let s = 0; s < n; s++) {
        cordAt(from, to, (s + 0.5) / n, a)
        this.hung.push({ ...a, salt: (this.hung.length * 2.4) % 6.283 })
      }
    })
    this.cords.geometry.dispose()
    this.cords.geometry = p.merge()
  }

  /** `hung`: whether the plaza is shown at all; `level`: how many are still in the sky. */
  update(dt: number, level: number, hung: boolean): void {
    this.time += dt
    const { mesh, m, q, at, size, tilt, time: t } = this
    const [w, h] = this.look.shape
    let n = 0
    for (const l of this.loose) {
      const y = ((l.from * SKY.top + t * l.rise) % SKY.top) / SKY.top
      // they come out of the yards, and go out one by one high up
      const k = Math.min(1, y * 9, (1 - y) * 5) * Math.min(1, level * 1.5)
      if (k <= 0.01) continue
      const a = l.a + t * 0.006
      at.set(Math.sin(a) * l.r + 6 * y + Math.sin(t * 0.3 + l.salt), y * SKY.top + 0.4, Math.cos(a) * l.r + Math.cos(t * 0.23 + l.salt))
      size.set(w * 2.3, h * 1.9, w * 2.3).multiplyScalar(k)
      q.setFromEuler(tilt.set(Math.sin(t * 0.7 + l.salt) * 0.08, l.salt, Math.cos(t * 0.6 + l.salt) * 0.08))
      mesh.setMatrixAt(n++, m.compose(at, q, size))
    }
    if (hung) for (const l of this.hung) {
      const s = Math.sin(t * 1.15 + l.salt) * 0.13 + Math.sin(t * 0.47 + l.x) * 0.06
      q.setFromEuler(tilt.set(s, l.salt, s * 0.6))
      mesh.setMatrixAt(n++, m.compose(at.set(l.x, l.y, l.z), q, size.set(w * 1.55, h * 1.3, w * 1.55)))
    }
    this.cords.visible = hung
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = true
  }

  info() {
    return { hung: this.hung.length, shown: this.mesh.visible ? this.mesh.count : 0 }
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
    this.cords.geometry.dispose()
    this.cords.material.dispose()
  }
}
