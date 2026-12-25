// The floor's waking spots as they are drawn: one instanced mesh for the ground and one for the motes over it, whichever of
// the four kinds are awake. A spot that wakes writes its own places in the buffers; with none awake nothing is drawn.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { fitDecal } from '../../game/decals.ts'
import { FLOOR, FloorPicker, KIND, MOTES, POOL, SpotPool, floorHash, type Meeting, type Tier } from './rules.ts'
import { groundMaterial, moteMaterial, type Shared } from './shaders.ts'

export interface Ground {
  heightAt(x: number, z: number): number
  /** metres to the nearest wall */
  clearAt(x: number, z: number): number
}

/** Over the ground (m), and how far to either side its slope is read. */
const LIFT = 0.05
const SLOPE = 0.7
/** The buffers are made for the best tier: another one only uses fewer of their places. */
const SPOTS = POOL.high
const EACH = MOTES.high

export class ArenaFloor {
  readonly spots: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  readonly motes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial>
  tier: Tier
  /** woken so far, by faction, and by how many clashes */
  readonly made: Record<FactionId, number> = { stone: 0, tide: 0, flame: 0, gale: 0 }
  clashes = 0
  private readonly ground: Ground
  private readonly shared: Shared
  private readonly pools: Readonly<Record<Tier, SpotPool>>
  private pool: SpotPool
  private readonly picker = new FloorPicker()
  private readonly aSpot: THREE.InstancedBufferAttribute
  private readonly aHalf: THREE.InstancedBufferAttribute
  private readonly aHome: THREE.InstancedBufferAttribute
  private readonly aMote: THREE.InstancedBufferAttribute
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly spin = new THREE.Quaternion()
  private readonly n = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private share = 1
  private until = 0
  private gone = false

  /** `calm`: Reduce motion; nothing flies and nothing turns. */
  constructor(parent: THREE.Object3D, ground: Ground, tier: Tier, calm = false) {
    this.ground = ground
    this.tier = tier
    this.shared = { now: { value: 0 }, motion: { value: calm ? 0 : 1 } }
    this.pools = { low: new SpotPool(POOL.low), medium: new SpotPool(POOL.medium), high: new SpotPool(POOL.high) }
    this.pool = this.pools[tier]
    const buffer = (count: number, size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
      a.setUsage(THREE.DynamicDrawUsage)
      return a
    }
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    plane.setAttribute('aSpot', (this.aSpot = buffer(SPOTS, 4)))
    plane.setAttribute('aHalf', (this.aHalf = buffer(SPOTS, 1)))
    this.spots = new THREE.InstancedMesh(plane, groundMaterial(this.shared), SPOTS)
    this.spots.name = 'arena-floor-spots'
    this.spots.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.spots.count = 0
    this.spots.receiveShadow = true
    this.spots.renderOrder = 1

    const card = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(card.index)
    g.setAttribute('position', card.attributes.position)
    g.setAttribute('aHome', (this.aHome = buffer(SPOTS * EACH, 4)))
    g.setAttribute('aMote', (this.aMote = buffer(SPOTS * EACH, 4)))
    g.instanceCount = 0
    this.motes = new THREE.Mesh(g, moteMaterial(this.shared))
    this.motes.name = 'arena-floor-motes'
    this.motes.renderOrder = 2
    for (const mesh of [this.spots, this.motes]) {
      mesh.frustumCulled = false
      mesh.castShadow = false
      mesh.visible = false
      parent.add(mesh)
    }
  }

  get now(): number {
    return this.shared.now.value
  }

  get awake(): number {
    return this.gone ? 0 : this.pool.awake(this.now)
  }

  /** Two elements have met. `share`: of the motes that are thrown (fewer while frames run late). How many spots woke. */
  clash(m: Meeting, share = 1): number {
    if (this.gone) return 0
    if (this.pool !== this.pools[this.tier] && !this.awake) this.pool = this.pools[this.tier]
    this.share = share
    const woke = this.picker.pick(m, this.tier, this.wake)
    if (woke) this.clashes++
    return woke
  }

  private readonly wake = (ix: number, iz: number, x: number, z: number, faction: FactionId, delay: number, power: number): boolean => {
    const { ground, now, n, m, aSpot, aHalf } = this
    const kind = KIND[faction]
    const [least, most] = FLOOR.radius
    let r = least + (most - least) * Math.min(1, power * 0.6 + floorHash(ix, iz, 2) * 0.4)
    r *= fitDecal(x, z, r * 2, r * 2, ground.heightAt, ground.clearAt)
    if (r < least * 0.7) return false
    const born = now + delay
    const life = FLOOR.life[kind]
    const i = this.pool.take(ix, iz, now, born + life)
    if (i < 0) return false
    const y = ground.heightAt(x, z)
    n.set(ground.heightAt(x - SLOPE, z) - ground.heightAt(x + SLOPE, z), 2 * SLOPE, ground.heightAt(x, z - SLOPE) - ground.heightAt(x, z + SLOPE)).normalize()
    this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, n).multiply(this.spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, floorHash(ix, iz, 3) * Math.PI * 2))
    m.compose(this.p.set(x, y + LIFT, z), this.q, this.s.set(r, 1, r))
    this.spots.setMatrixAt(i, m)
    this.sent(this.spots.instanceMatrix, i, 1)
    const seed = floorHash(ix, iz, 4)
    aSpot.setXYZW(i, born, life, kind, seed)
    this.sent(aSpot, i, 1)
    aHalf.setX(i, r)
    this.sent(aHalf, i, 1)
    this.spots.count = Math.max(this.spots.count, i + 1)
    this.rise(i, x, y, z, r, born, life, kind, seed)
    this.spots.visible = true
    this.until = Math.max(this.until, born + life)
    this.made[faction]++
    return true
  }

  /** The motes of place `i`. Those that are not thrown have no life, and are drawn with no size. */
  private rise(i: number, x: number, y: number, z: number, r: number, born: number, life: number, kind: number, seed: number): void {
    const { aHome, aMote } = this
    const many = this.shared.motion.value ? Math.round(MOTES[this.tier] * Math.min(1, Math.max(0, this.share))) : 0
    for (let k = 0, j = i * EACH; k < EACH; k++, j++) {
      aHome.setXYZW(j, x, y, z, r)
      aMote.setXYZW(j, born, k < many ? life : 0, kind, seed * 7 + k * 0.61)
    }
    this.sent(aHome, i * EACH, EACH)
    this.sent(aMote, i * EACH, EACH)
    if (!many) return
    this.motes.geometry.instanceCount = Math.max(this.motes.geometry.instanceCount, (i + 1) * EACH)
    this.motes.visible = true
  }

  private sent(a: THREE.BufferAttribute, from: number, count: number): void {
    a.addUpdateRange(from * a.itemSize, count * a.itemSize)
    a.needsUpdate = true
  }

  /** One frame of the fight's time. True: the floor has just fallen asleep, and its clock begins again at 0. */
  step(dt: number): boolean {
    if (this.gone) return false
    this.shared.now.value += dt
    if (!this.spots.count || this.now < this.until) return false
    this.pool.clear()
    this.spots.count = 0
    this.motes.geometry.instanceCount = 0
    this.spots.visible = this.motes.visible = false
    this.shared.now.value = 0
    this.until = 0
    return true
  }

  /** Has both programs made before the first clash, for the target the match is drawn into. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    const was = renderer.getRenderTarget()
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    this.spots.visible = this.motes.visible = true
    renderer.setRenderTarget(target)
    try {
      renderer.compile(this.spots, camera, scene)
      renderer.compile(this.motes, camera, scene)
    } finally {
      this.spots.visible = this.motes.visible = false
      renderer.setRenderTarget(was)
      target.dispose()
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const mesh of [this.spots, this.motes]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    this.spots.dispose()
  }
}
