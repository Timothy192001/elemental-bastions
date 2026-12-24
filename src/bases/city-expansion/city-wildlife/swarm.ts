// One kind of creature, one instanced mesh, one draw call: poses in, matrices and `aAnim` out.
import * as THREE from 'three'
import { triangles } from './shapes.ts'
import type { Pose } from './motion.ts'
import type { Skin } from './materials.ts'

const pos = new THREE.Vector3()
const quat = new THREE.Quaternion()
const euler = new THREE.Euler(0, 0, 0, 'YXZ')
const size = new THREE.Vector3()
const matrix = new THREE.Matrix4()

export class Swarm {
  readonly mesh: THREE.InstancedMesh
  private readonly anim: THREE.InstancedBufferAttribute
  private readonly most: number
  private readonly scale: number

  constructor(name: string, geometry: THREE.BufferGeometry, skin: Skin, most: number, scale: number, order = 0) {
    this.most = most
    this.scale = scale
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
    this.anim.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aAnim', this.anim)
    this.mesh = new THREE.InstancedMesh(geometry, skin.material, most)
    this.mesh.name = `wildlife-${name}`
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // They are all over the city; working out their bounds each frame would cost more than drawing them.
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
    if (skin.depth) this.mesh.customDepthMaterial = skin.depth
  }

  get count(): number {
    return this.mesh.count
  }

  set count(n: number) {
    this.mesh.count = Math.min(n, this.most)
    this.mesh.visible = n > 0
  }

  get triangles(): number {
    return triangles(this.mesh.geometry) * this.mesh.count
  }

  tint(i: number, color: THREE.Color): void {
    this.mesh.setColorAt(i, color)
  }

  put(i: number, p: Pose, k = 1): void {
    pos.set(p.x, p.y, p.z)
    quat.setFromEuler(euler.set(p.pitch, p.yaw, p.roll, 'YXZ'))
    matrix.compose(pos, quat, size.setScalar(p.scale * this.scale * k))
    matrix.toArray(this.mesh.instanceMatrix.array, i * 16)
    this.anim.set(p.anim, i * 4)
  }

  done(): void {
    this.mesh.instanceMatrix.needsUpdate = true
    this.anim.needsUpdate = true
  }

  /** The materials are the wardrobe's. */
  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.dispose()
  }
}
