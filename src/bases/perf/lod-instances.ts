// Many copies of one thing with levels of detail, drawn only where the camera looks: what InstancedMesh2 would be used for
// (README: why not the package). For turrets, shots, crates, wall pieces. Soldiers have crowd.ts.
//
// One THREE.InstancedMesh a level. Each frame `update` packs the copies in view into the front of their level's buffer and
// uploads that part only. Off-screen copies cost a sphere test; an empty level is not drawn. Nothing is allocated a frame.
import * as THREE from 'three'

export interface LodLevel {
  geometry: THREE.BufferGeometry
  /** used up to this distance (m); the last level's end is where the thing is no longer drawn (Infinity: always) */
  to: number
  shadow?: boolean
}

/** A copy goes back to a finer level only this much nearer than where it left it: no flicker at the edge. */
const BACK = 0.92

const _m = new THREE.Matrix4()
const _f = new THREE.Frustum()
const _s = new THREE.Sphere()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _k = new THREE.Vector3()

export class LodInstances {
  readonly group = new THREE.Group()
  readonly meshes: THREE.InstancedMesh[]
  /** copies drawn and left out in the last `update` */
  drawn = 0
  culled = 0
  private readonly mats: Float32Array
  private readonly shown: Uint8Array
  private readonly level: Uint8Array
  private readonly size: Float32Array
  private readonly levels: LodLevel[]
  private readonly radius: number
  private readonly pad: number
  private readonly mid = new THREE.Vector3()
  private high = 0

  /** `pad`: metres added to the sphere test, so a thing just off screen still throws its shadow into the picture. */
  constructor(scene: THREE.Object3D, levels: LodLevel[], material: THREE.Material, slots: number, pad = 2) {
    this.levels = levels
    this.mats = new Float32Array(slots * 16)
    this.shown = new Uint8Array(slots)
    this.level = new Uint8Array(slots)
    this.size = new Float32Array(slots)
    const g = levels[0].geometry
    if (!g.boundingSphere) g.computeBoundingSphere()
    this.mid.copy(g.boundingSphere!.center)
    this.radius = g.boundingSphere!.radius
    this.pad = pad
    this.meshes = levels.map((l) => {
      const m = new THREE.InstancedMesh(l.geometry, material, slots)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.count = 0
      m.visible = false
      m.frustumCulled = false // (each copy is tested here)
      m.castShadow = l.shadow ?? false
      m.receiveShadow = true
      m.userData.culledByCopy = true // (the audit: this one is looked after)
      m.userData.range = { start: 0, count: 0 }
      this.group.add(m)
      return m
    })
    scene.add(this.group)
  }

  /** Put copy `i` somewhere. */
  place(i: number, x: number, y: number, z: number, yaw = 0, scale = 1): void {
    this.placeQuat(i, x, y, z, _q.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)), scale)
  }

  placeQuat(i: number, x: number, y: number, z: number, q: THREE.Quaternion, scale = 1): void {
    _m.compose(_p.set(x, y, z), q, _k.set(scale, scale, scale)).toArray(this.mats, i * 16)
    this.size[i] = scale
    this.shown[i] = 1
    if (i >= this.high) this.high = i + 1
  }

  hide(i: number): void {
    this.shown[i] = 0
  }

  /** Before drawing, with the camera where it will be drawn from. `near`: below 1, coarser levels start nearer. */
  update(camera: THREE.Camera, near = 1): void {
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    _f.setFromProjectionMatrix(_m)
    const cw = camera.matrixWorld.elements
    const cx = cw[12], cy = cw[13], cz = cw[14]
    const last = this.levels.length - 1
    for (const m of this.meshes) m.count = 0
    this.drawn = this.culled = 0
    for (let i = 0; i < this.high; i++) {
      if (!this.shown[i]) continue
      const o = i * 16, M = this.mats, c = this.mid
      _s.center.set(M[o] * c.x + M[o + 4] * c.y + M[o + 8] * c.z + M[o + 12], M[o + 1] * c.x + M[o + 5] * c.y + M[o + 9] * c.z + M[o + 13], M[o + 2] * c.x + M[o + 6] * c.y + M[o + 10] * c.z + M[o + 14])
      _s.radius = this.radius * this.size[i] + this.pad
      const d = Math.hypot(_s.center.x - cx, _s.center.y - cy, _s.center.z - cz)
      let l = this.level[i]
      while (l < last && d > this.levels[l].to * near) l++
      while (l > 0 && d < this.levels[l - 1].to * near * BACK) l--
      this.level[i] = l
      if ((l === last && d > this.levels[last].to) || !_f.intersectsSphere(_s)) {
        this.culled++
        continue
      }
      const mesh = this.meshes[l]
      const A = mesh.instanceMatrix.array as Float32Array
      let a = mesh.count++ * 16
      for (let k = o; k < o + 16; k++) A[a++] = M[k]
      this.drawn++
    }
    for (const m of this.meshes) {
      m.visible = m.count > 0
      if (!m.visible) continue
      const r = m.userData.range as { start: number; count: number }
      r.count = m.count * 16
      // (three.js empties the list after each upload; the same range goes back in)
      m.instanceMatrix.updateRanges.length = 0
      m.instanceMatrix.updateRanges.push(r)
      m.instanceMatrix.needsUpdate = true
    }
  }

  clear(): void {
    this.shown.fill(0)
    this.high = 0
    for (const m of this.meshes) { m.count = 0; m.visible = false }
  }

  /** Geometries and the material belong to whoever made them. */
  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) m.dispose()
  }
}
