// The better cannons as they are seen on the wall: `cannon-upgrades`' slide, carriage and barrel of each tier in place of the
// ramparts' own gun. All of a tier's are three draw calls, whatever their number. They come into the picture only once
// their shader is there: until then the old gun stands, so nothing stalls on a phone.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { BATTERY, TIERS, type CannonTier } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { cannonMaterial, cannonShapes } from '../../bases/city-expansion/cannon-upgrades/cannonGeometry.ts'
import { Copies } from '../../bases/city-expansion/cannon-upgrades/shellVisuals.ts'
import { CANNON, recoilOf, type WallCannon } from '../../bases/city-expansion/wall-defense/wallCannons.ts'

/** What is used of the ramparts' own cannons (`CannonVisuals` of wall-defense). */
export interface OldGuns {
  group: THREE.Object3D
  carriage: THREE.InstancedMesh
  barrel: THREE.InstancedMesh
  core: THREE.InstancedMesh
  update(list: readonly WallCannon[], time: number): void
}

interface Parts {
  slide: Copies
  carriage: Copies
  barrel: Copies
}

const NONE = new THREE.Matrix4().makeScale(0, 0, 0)

export class TierLooks {
  readonly group = new THREE.Group()
  private readonly old: OldGuns
  private readonly tier: (c: WallCannon) => CannonTier
  private readonly solid = cannonMaterial()
  private readonly parts = new Map<CannonTier, Parts>()
  /** the block that brings a slide up to the old gun's height */
  private readonly risers: THREE.InstancedMesh
  private readonly laid: OldGuns['update']
  private readonly before: THREE.Object3D['onBeforeRender']
  private view: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera; target: THREE.WebGLRenderTarget | null } | null = null
  private state: 'waiting' | 'compiling' | 'shown' = 'waiting'
  private gone = false
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)

  /** `after`: called behind every step of the raid's cannons. */
  constructor(old: OldGuns, list: readonly WallCannon[], faction: FactionId, tier: (c: WallCannon) => CannonTier, shadow: boolean, after: () => void) {
    this.old = old
    this.tier = tier
    this.group.name = 'wall-cannon-upgrades'
    this.group.visible = false
    const count = (t: CannonTier): number => list.filter((c) => tier(c) === t).length
    for (const t of [2, 3] as const) {
      const n = count(t)
      if (!n) continue
      const g = cannonShapes(faction, t)
      const make = (shape: THREE.BufferGeometry): Copies => new Copies(this.group, shape, this.solid, n, 'aHeat', shadow)
      this.parts.set(t, { slide: make(g.slide), carriage: make(g.carriage), barrel: make(g.barrel) })
    }
    const block = new THREE.CylinderGeometry(1.1, 1.2, 1, 32).translate(0, 0.5, 0)
    const iron = new THREE.Color(0x3a3b3d)
    block.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: block.attributes.position.count }, () => iron.toArray()).flat(), 3))
    // (dull iron in the tiers' own shader)
    block.setAttribute('aLoc', block.attributes.position.clone())
    block.setAttribute('aStuff', new THREE.Float32BufferAttribute(Array.from({ length: block.attributes.position.count }, () => [0.6, 0.85, 0, 0]).flat(), 4))
    block.setAttribute('aHeat', new THREE.InstancedBufferAttribute(new Float32Array(count(2) + count(3)), 1))
    this.risers = new THREE.InstancedMesh(block, this.solid, count(2) + count(3))
    this.risers.frustumCulled = false
    this.risers.receiveShadow = shadow
    this.group.add(this.risers)
    old.group.add(this.group)

    this.before = old.carriage.onBeforeRender
    old.carriage.onBeforeRender = (renderer, scene, camera) => {
      this.view = { renderer, scene, camera, target: renderer.getRenderTarget() }
      old.carriage.onBeforeRender = this.before
    }
    const { update } = old
    this.laid = (guns, time) => {
      update.call(old, guns, time)
      if (this.gone) return
      this.compile()
      if (this.state === 'shown') this.draw(guns, time)
      after()
    }
    old.update = this.laid
  }

  get shown(): boolean {
    return this.state === 'shown'
  }

  show(): void {
    if (this.gone) return
    this.state = 'shown'
    this.view = null
    this.group.visible = true
  }

  /** `renderer.compileAsync`, but asked a step at a time: that one goes on asking after a raid that has ended, and throws. */
  private compile(): void {
    if (this.state === 'compiling' && this.view) {
      const { currentProgram } = this.view.renderer.properties.get(this.solid) as { currentProgram?: { isReady?(): boolean } }
      if (currentProgram?.isReady?.() ?? true) this.show()
    }
    if (this.state !== 'waiting' || !this.view) return
    this.state = 'compiling'
    const { renderer, scene, camera, target } = this.view
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try {
      renderer.compile(this.group, camera, scene)
    } catch (e) {
      console.warn('wall-cannon-upgrades: compiled when first drawn.', e)
      this.show()
    }
    renderer.setRenderTarget(was)
  }

  private draw(list: readonly WallCannon[], time: number): void {
    const { old, m, p, q, e, s } = this
    for (const x of this.parts.values()) {
      x.slide.begin()
      x.carriage.begin()
      x.barrel.begin()
    }
    let n = 0
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      const t = this.tier(c)
      const part = this.parts.get(t)
      if (!part) continue
      old.carriage.setMatrixAt(i, NONE)
      old.barrel.setMatrixAt(i, NONE)
      old.core.setMatrixAt(i, NONE)
      const yaw = c.out + c.yaw
      const back = recoilOf(c) * (TIERS[t].kick / TIERS[1].kick)
      const [sx, sz] = [Math.sin(yaw) * back, Math.cos(yaw) * back]
      const floor = c.y - BATTERY.hinge[t]
      const full = 1 - c.load / c.loadTime
      // its lit parts: spent by a shot, brighter as it loads, breathing when it is ready
      const heat = c.since < 0.25 ? 2.4 - c.since * 8 : c.load > 0 ? 0.15 + 0.75 * full * full : 1.1 + 0.2 * Math.sin(time * 2.6 + c.x)
      q.setFromEuler(e.set(0, yaw, 0))
      s.set(1, floor - (c.y - CANNON.hinge), 1)
      this.risers.setMatrixAt(n++, m.compose(p.set(c.x, c.y - CANNON.hinge, c.z), q, s))
      s.set(1, 1, 1)
      part.slide.put(m.compose(p.set(c.x, floor, c.z), q, s), heat)
      part.carriage.put(m.compose(p.set(c.x - sx, floor, c.z - sz), q, s), heat)
      q.setFromEuler(e.set(-c.pitch - back * 0.1, yaw, 0))
      part.barrel.put(m.compose(p.set(c.x - sx, c.y, c.z - sz), q, s), heat)
    }
    this.risers.instanceMatrix.needsUpdate = true
    for (const x of this.parts.values()) {
      x.slide.end()
      x.carriage.end()
      x.barrel.end()
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    const { old } = this
    if (old.update === this.laid) delete (old as Partial<OldGuns>).update
    old.carriage.onBeforeRender = this.before
    this.group.removeFromParent()
    for (const x of this.parts.values()) for (const c of [x.slide, x.carriage, x.barrel]) c.dispose()
    this.risers.geometry.dispose()
    this.risers.dispose()
    this.solid.dispose()
  }
}
