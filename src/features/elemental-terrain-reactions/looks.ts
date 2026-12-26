// The zones as they are drawn: one instanced mesh for all that flies and one for the mud. The buffers are made once, a zone
// writes only its own places as it begins, and with nothing on the field nothing is drawn.
import * as THREE from 'three'
import { KIND, PUFFS, RULES, type Tier, type Zone } from './rules.ts'
import { FLIES, WAITS, mudMaterial, puffMaterial, type Shared } from './shaders.ts'

const EACH = PUFFS.high
/** Over the ground (m), and how far to either side its slope is read. */
const LIFT = 0.045
const SLOPE = 0.9

export class ReactionLooks {
  readonly puffs: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial>
  readonly mud: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  tier: Tier
  private readonly shared: Shared
  private readonly heightAt: (x: number, z: number) => number
  private readonly aHome: THREE.InstancedBufferAttribute
  private readonly aPuff: THREE.InstancedBufferAttribute
  private readonly aWay: THREE.InstancedBufferAttribute
  private readonly aMud: THREE.InstancedBufferAttribute
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly n = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private flying = -Infinity
  private lying = -Infinity
  private priming = 0
  private count = 0

  /** `calm`: Reduce motion. */
  constructor(parent: THREE.Object3D, heightAt: (x: number, z: number) => number, tier: Tier, calm = false) {
    this.heightAt = heightAt
    this.tier = tier
    this.shared = { now: { value: 0 }, motion: { value: calm ? 0 : 1 } }
    const buffer = (count: number, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
      a.setUsage(THREE.DynamicDrawUsage)
      return a
    }
    const card = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(card.index)
    g.setAttribute('position', card.attributes.position)
    g.setAttribute('aHome', (this.aHome = buffer(RULES.zones * EACH, 4)))
    g.setAttribute('aPuff', (this.aPuff = buffer(RULES.zones * EACH, 4)))
    g.setAttribute('aWay', (this.aWay = buffer(RULES.zones * EACH, 2)))
    g.instanceCount = RULES.zones * EACH
    this.puffs = new THREE.Mesh(g, puffMaterial(this.shared))
    this.puffs.name = 'terrain-reaction-puffs'
    this.puffs.renderOrder = 3
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    plane.setAttribute('aMud', (this.aMud = buffer(RULES.zones, 4)))
    this.mud = new THREE.InstancedMesh(plane, mudMaterial(this.shared), RULES.zones)
    this.mud.name = 'terrain-reaction-mud'
    this.mud.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mud.receiveShadow = true
    this.mud.renderOrder = 1
    for (const mesh of [this.puffs, this.mud]) {
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.visible = false
      parent.add(mesh)
    }
  }

  /** A zone has begun. `share`: of its particles (fewer while frames run late). */
  show(z: Zone, share = 1): void {
    const { aHome, aPuff, aWay, aMud } = this
    const kind = KIND[z.id]
    const y = this.heightAt(z.x, z.z)
    const seed = ++this.count * 0.618
    const from = z.slot * EACH
    const many = Math.max(3, Math.round(PUFFS[this.tier] * Math.min(1, Math.max(0, share)) * (this.shared.motion.value ? 1 : 0.5)))
    for (let k = 0, j = from; k < EACH; k++, j++) {
      aHome.setXYZW(j, z.x, y, z.z, z.r)
      aPuff.setXYZW(j, z.born, k < many ? 1 : 0, kind, (seed % 13) + k * 0.71)
      aWay.setXY(j, z.dx, z.dz)
    }
    this.sent(aHome, from, EACH)
    this.sent(aPuff, from, EACH)
    this.sent(aWay, from, EACH)
    this.flying = Math.max(this.flying, z.born + FLIES[kind] + WAITS[kind])
    this.puffs.visible = true
    const lies = z.id === 'mud'
    if (lies) {
      const h = this.heightAt
      const n = this.n.set(h(z.x - SLOPE, z.z) - h(z.x + SLOPE, z.z), 2 * SLOPE, h(z.x, z.z - SLOPE) - h(z.x, z.z + SLOPE)).normalize()
      this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, n)
      this.mud.setMatrixAt(z.slot, this.m.compose(this.p.set(z.x, y + LIFT, z.z), this.q, this.s.set(z.r * 1.12, 1, z.r * 1.12)))
      this.sent(this.mud.instanceMatrix, z.slot, 1)
      this.lying = Math.max(this.lying, z.until)
      this.mud.visible = true
    }
    // (another kind takes over a place: no old mud under it)
    aMud.setXYZW(z.slot, z.born, lies ? z.until - z.born : 0, z.r, seed % 1)
    this.sent(aMud, z.slot, 1)
  }

  private sent(a: THREE.BufferAttribute, from: number, count: number): void {
    a.addUpdateRange(from * a.itemSize, count * a.itemSize)
    a.needsUpdate = true
  }

  /** Once a picture, with the fight's own clock. */
  draw(now: number): void {
    this.shared.now.value = now
    if (this.priming > 0 && --this.priming > 0) return
    this.puffs.visible = now < this.flying
    this.mud.visible = now < this.lying
  }

  /** The field is empty: nothing more is drawn. */
  clear(): void {
    this.flying = this.lying = -Infinity
    this.puffs.visible = this.mud.visible = false
  }

  /** Has both programs made before the first reaction, for the target a match is drawn into. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    const was = renderer.getRenderTarget()
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    this.puffs.visible = this.mud.visible = true
    renderer.setRenderTarget(target)
    try {
      renderer.compile(this.puffs, camera, scene)
      renderer.compile(this.mud, camera, scene)
    } finally {
      this.puffs.visible = this.mud.visible = false
      renderer.setRenderTarget(was)
      target.dispose()
    }
  }

  /** ... where the renderer is not ours to ask: both are in the first two pictures, with nothing in them to see. */
  prime(): void {
    this.priming = 3
    this.puffs.visible = this.mud.visible = true
  }

  dispose(): void {
    for (const mesh of [this.puffs, this.mud]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.mud.dispose()
  }
}
