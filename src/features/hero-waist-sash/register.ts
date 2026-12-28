// The sash at the hero's hip as real cloth: lit, folded, knotted and clear of the legs, where a flat strip in one bright
// colour hung before. The strip's own feature still works out how it swings; here it is only given a body (README.md).
import * as THREE from 'three'
import { dressGear } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { Ribbon } from '../astra-ref-ribbon-speed/effects.ts'
import { LENGTH } from '../astra-ref-ribbon-speed/physics.ts'
import type { FeaturePlugin } from '../types.ts'
import { LONG, WIDE, sashPicture } from './picture.ts'
import { Tails, type Chain } from './tails.ts'

const NAMES = ['pelvis', 'spine_01', 'Head', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'] as const

/** What the fighters' own cloth reads its marks, its rim and the ground's light from (`captain.ts`). */
interface Light {
  marksU: { value: THREE.Vector4 }
  rimU: { value: THREE.Vector4 }
  fadeU: { value: number }
  groundU: { value: number }
}

class Sash {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly tails = new Tails()
  private readonly chain: Chain = { points: new Float64Array(3), link: LENGTH }
  private readonly pictures = new Map<ElementId, THREE.DataTexture>()
  private readonly bones: (THREE.Object3D | undefined)[] = []
  private pelvis: THREE.Object3D | null = null
  private worn: Partial<Light> | null = null
  /** one material for every body the hero has: its shader reads these, which are pointed at the body's own */
  private readonly light: Light = {
    marksU: { value: new THREE.Vector4(0, 0, 0, 0) },
    rimU: { value: new THREE.Vector4(0, 0, 0, 0) },
    fadeU: { value: 1 },
    groundU: { value: 0 },
  }

  constructor() {
    const g = new THREE.BufferGeometry(), t = this.tails
    g.setAttribute('position', new THREE.BufferAttribute(t.position, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('normal', new THREE.BufferAttribute(t.normal, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(t.color, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(t.uv, 2))
    g.setIndex(new THREE.BufferAttribute(t.index, 1))
    const mat = new THREE.MeshStandardMaterial({ name: 'cloth-sash', side: THREE.DoubleSide, vertexColors: true, roughness: 0.84, metalness: 0, map: this.picture('fire') })
    dressGear(Object.assign(new THREE.Object3D(), { userData: this.light }), [mat])
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.name = 'hero-waist-sash'
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  private picture(el: ElementId): THREE.DataTexture {
    let map = this.pictures.get(el)
    if (!map) {
      map = new THREE.DataTexture(sashPicture(el), WIDE, LONG, THREE.RGBAFormat)
      map.colorSpace = THREE.SRGBColorSpace
      map.magFilter = THREE.LinearFilter
      map.minFilter = THREE.LinearMipmapLinearFilter
      map.generateMipmaps = true
      map.anisotropy = 4
      map.needsUpdate = true
      this.pictures.set(el, map)
    }
    return map
  }

  dress(el: ElementId): void {
    this.mesh.material.map = this.picture(el)
    this.pelvis = null
  }

  private find(pelvis: THREE.Object3D): void {
    this.pelvis = pelvis
    this.worn = null
    this.tails.reset()
    for (let i = 0; i < NAMES.length; i++) this.bones[i] = pelvis.getObjectByName(NAMES[i])
    for (let o: THREE.Object3D | null = pelvis; o && !this.worn; o = o.parent) if (o.userData.groundU) this.worn = o.userData as Partial<Light>
  }

  step(dt: number, pelvis: THREE.Object3D, points: Float64Array): void {
    if (pelvis !== this.pelvis) this.find(pelvis)
    const { tails, bones, worn, light } = this
    for (let i = 0; i < NAMES.length; i++) {
      const e = (bones[i] ?? pelvis).matrixWorld.elements
      tails.joints[i * 3] = e[12]
      tails.joints[i * 3 + 1] = e[13]
      tails.joints[i * 3 + 2] = e[14]
    }
    this.chain.points = points
    tails.step(dt, this.chain)
    const { position, normal } = this.mesh.geometry.attributes
    position.needsUpdate = true
    normal.needsUpdate = true
    if (!worn) return
    if (worn.marksU) light.marksU.value = worn.marksU.value
    if (worn.rimU) light.rimU.value = worn.rimU.value
    if (worn.fadeU) light.fadeU.value = worn.fadeU.value
    if (worn.groundU) light.groundU.value = worn.groundU.value
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    for (const t of this.pictures.values()) t.dispose()
  }
}

const plugin: FeaturePlugin = {
  id: 'hero-waist-sash',
  label: 'Waist sash of real cloth',
  mount(ctx) {
    const sash = new Sash()
    let strip: THREE.Object3D | null = null
    let live = true
    /** In the strip's place, in its group: it comes and goes, and changes scenes, with it. */
    const take = (mesh: THREE.Object3D): void => {
      if (strip === mesh && sash.mesh.parent === mesh.parent) return
      if (strip && strip !== mesh) strip.visible = true
      strip = mesh
      mesh.visible = false
      mesh.parent?.add(sash.mesh)
    }
    // (there already, for it mounts before this: the sash's shader is made behind the loading screen)
    const there = ctx.scene.getObjectByName('sprint-sash')
    if (there) take(there)

    const proto = Ribbon.prototype
    const { step, dress } = proto
    const moved: Ribbon['step'] = function (this: Ribbon, dt, pelvis, yaw, vx, vz) {
      step.call(this, dt, pelvis, yaw, vx, vz)
      if (!live) return
      take(this.mesh)
      sash.step(dt, pelvis, this.sash.points)
    }
    const dressed: Ribbon['dress'] = function (this: Ribbon, el) {
      dress.call(this, el)
      if (live) sash.dress(el)
    }
    proto.step = moved
    proto.dress = dressed
    return () => {
      live = false
      if (proto.step === moved) proto.step = step
      if (proto.dress === dressed) proto.dress = dress
      if (strip) strip.visible = true
      sash.dispose()
    }
  },
}

export default plugin
