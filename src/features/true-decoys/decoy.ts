// A fighter's body held as it was: their own meshes, drawn once more by a copy of their bones. No vertex is touched on the
// processor and no mesh is made in a fight; what a decoy needs is there from the start.
import * as THREE from 'three'
import { DECOY, misfit, shades, type Kind } from './rules.ts'
import { makeSkin, type Skin } from './skin.ts'

/** Bones that stay where they were put. */
class HeldBones extends THREE.Skeleton {
  constructor() {
    super([])
    const side = Math.ceil(Math.sqrt(DECOY.bones * 4))
    this.boneMatrices = new Float32Array(side * side * 4)
    this.boneTexture = new THREE.DataTexture(this.boneMatrices as Float32Array<ArrayBuffer>, side, side, THREE.RGBAFormat, THREE.FloatType)
    this.boneTexture.needsUpdate = true
  }

  /** (three.js asks for this in every picture) */
  override update(): void {}

  hold(from: THREE.Skeleton): void {
    const { bones, boneInverses } = from
    for (let i = 0; i < bones.length; i++) M.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).toArray(this.boneMatrices, i * 16)
    this.boneTexture!.needsUpdate = true
  }
}

const M = new THREE.Matrix4()

/** What of a body is worn or skin: not a shell of light round it, nor a thing that is switched off. */
function solid(o: THREE.Object3D): o is THREE.SkinnedMesh {
  const m = o as THREE.SkinnedMesh
  if (!m.isSkinnedMesh || !m.visible || m.skeleton instanceof HeldBones) return false
  const mat = Array.isArray(m.material) ? m.material[0] : m.material
  return !!mat && mat.visible && mat.depthWrite && mat.blending === THREE.NormalBlending
}

/** The drawn body of whoever stands at (x, z) and faces `yaw`: all that hangs on one set of bones. Empty: nobody is drawn there. */
export function bodyAt(scene: THREE.Object3D, x: number, z: number, yaw: number): THREE.SkinnedMesh[] {
  let best = Infinity
  let bones: THREE.Skeleton | null = null
  scene.traverseVisible(o => {
    if (!solid(o) || o.skeleton === bones || o.skeleton.bones.length > DECOY.bones) return
    const e = o.matrixWorld.elements
    const off = misfit(e[12] - x, e[14] - z, Math.atan2(e[8], e[10]) - yaw)
    if (off < best) {
      best = off
      bones = o.skeleton
    }
  })
  const found: THREE.SkinnedMesh[] = []
  if (bones) scene.traverseVisible(o => { if (solid(o) && o.skeleton === bones && found.length < DECOY.parts) found.push(o) })
  return found
}

export class Decoy {
  readonly group = new THREE.Group()
  private readonly kind: Kind
  private readonly bones = new HeldBones()
  private readonly parts: THREE.SkinnedMesh[] = []
  private readonly skin: Skin
  private readonly none = new THREE.BufferGeometry()
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 3)

  constructor(kind: Kind, hex: number) {
    this.kind = kind
    this.group.name = `true-decoy-${kind}`
    this.group.visible = false
    this.skin = makeSkin(kind, hex)
    for (let i = 0; i < DECOY.parts; i++) {
      const m = new THREE.SkinnedMesh(this.none, this.skin.mat)
      m.bind(this.bones, new THREE.Matrix4())
      // (the bones say where it is; without a sphere of its own three.js would work one out, vertex by vertex)
      m.frustumCulled = false
      m.boundingSphere = this.sphere
      m.receiveShadow = true
      m.visible = false
      this.parts.push(m)
      this.group.add(m)
    }
  }

  get shown(): boolean {
    return this.group.visible
  }

  /** Whoever wears `body` leaves it standing here, with the ground (or the height they were at) at `y`. */
  leave(body: readonly THREE.SkinnedMesh[], x: number, y: number, z: number): void {
    if (!body.length) return this.clear()
    let top: THREE.Object3D = body[0]
    while (top.parent?.parent) top = top.parent
    top.updateMatrixWorld(true)
    this.bones.hold(body[0].skeleton)
    this.parts.forEach((m, i) => {
      const from = body[i]
      m.visible = !!from
      m.geometry = from?.geometry ?? this.none
      if (from) m.bindMatrix.copy(from.bindMatrix)
    })
    this.skin.foot.value.set(x, y, z)
    this.sphere.center.set(x, y + 1, z)
    this.group.visible = true
    this.at(0)
  }

  set tint(c: THREE.Color) {
    this.skin.tint.value.copy(c)
  }

  /** Every picture while it is shown. */
  at(k: number): void {
    this.skin.k.value = k
    const dark = shades(this.kind, k)
    if (this.parts[0].castShadow !== dark) for (let i = 0; i < this.parts.length; i++) this.parts[i].castShadow = dark
  }

  clear(): void {
    if (!this.group.visible) return
    this.group.visible = false
    // (nothing of a fighter who has left the match is held on to)
    for (let i = 0; i < this.parts.length; i++) {
      this.parts[i].geometry = this.none
      this.parts[i].visible = false
    }
  }

  dispose(): void {
    this.clear()
    this.group.removeFromParent()
    this.bones.dispose()
    this.skin.mat.dispose()
    this.none.dispose()
  }
}
