// Puts plans into the scene: one district, or a whole ring of them round a city.
import * as THREE from 'three'
import type { Polygon, Rect } from '../../layout/index.ts'
import { drawGround } from './ground.ts'
import { DistrictKit, type DistrictQuality } from './kit.ts'
import { MODELS } from './models.ts'
import { patchHeight, planDistrictStamp, planHeightAt, planSolids } from './plan.ts'
import { rectArea, toLocal, type Offset } from './place.ts'
import { planOuterCityRing, type OuterRingConfig, type OuterRingPlan } from './ring.ts'
import { DISTRICT_THEMES } from './theme.ts'
import type { DistrictPlan, DistrictSolid, DistrictStampConfig, DistrictStampKind, GroundPatch, ModelId, OuterTier, StampItem, WaterFall } from './types.ts'

export interface DistrictView {
  /** Sharper pictures and detail kept further off; 'high' unless given. */
  quality?: DistrictQuality
  shadows?: boolean
}

export interface DistrictStats {
  /** Worked out for everything in view at the present levels of detail, shadows not counted. */
  triangles: number
  drawCalls: number
}

/** Metres from a district's edge at which its small things go and its houses get plainer. */
const NEAR: Readonly<Record<DistrictQuality, number>> = { low: 26, high: 55 }
/** Its ground lies this much above the host's, so the two never flicker. */
export const GROUND_LIFT = 0.04

const eye = new THREE.Vector3()

/** One patch of city: its ground, and an instanced mesh per model. */
class Block {
  readonly root = new THREE.Group()
  private readonly models: { id: ModelId; mesh: THREE.InstancedMesh }[] = []
  private readonly own: THREE.BufferGeometry[] = []
  private readonly kit: DistrictKit
  private readonly shadows: boolean
  private readonly limit: number
  private readonly bounds: Rect
  private near = true

  constructor(kit: DistrictKit, name: string, bounds: Rect, items: readonly StampItem[], patches: readonly GroundPatch[], falls: readonly WaterFall[], holes: readonly Rect[], view: Required<DistrictView>) {
    this.kit = kit
    this.shadows = view.shadows
    this.limit = NEAR[view.quality]
    this.bounds = bounds
    this.root.name = name
    if (patches.length) this.lay(patches, falls, holes)
    const by = new Map<ModelId, StampItem[]>()
    for (const it of items) {
      const list = by.get(it.model)
      if (list) list.push(it)
      else by.set(it.model, [it])
    }
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const color = new THREE.Color()
    for (const [id, list] of by) {
      const mesh = new THREE.InstancedMesh(kit.shape(id, true), kit.materials.solid, list.length)
      mesh.name = id
      list.forEach((it, i) => {
        m.compose(new THREE.Vector3(it.x, it.y, it.z), q.setFromAxisAngle(up, it.yaw), new THREE.Vector3(...it.scale))
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, color.set(it.tint))
      })
      mesh.castShadow = mesh.receiveShadow = view.shadows
      mesh.customDepthMaterial = kit.materials.depth
      mesh.computeBoundingSphere()
      this.models.push({ id, mesh })
      this.root.add(mesh)
    }
  }

  private lay(patches: readonly GroundPatch[], falls: readonly WaterFall[], holes: readonly Rect[]): void {
    const { ground, fluid } = drawGround(DISTRICT_THEMES[this.kit.faction], patches, falls, holes)
    for (const [shape, mat, name] of [[ground, this.kit.materials.solid, 'ground'], [fluid, this.kit.materials.fluid, 'fluid']] as const) {
      if (!shape.triangles) continue
      const g = shape.geometry()
      this.own.push(g)
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = name
      mesh.receiveShadow = this.shadows
      if (name === 'ground' && patches.some((p) => p.y > 1)) {
        mesh.castShadow = this.shadows
        mesh.customDepthMaterial = this.kit.materials.depth
      }
      this.root.add(mesh)
    }
  }

  /** Close up or plain, by how far the camera is; needs `root`'s world matrix up to date. */
  look(camera: THREE.Object3D): void {
    eye.setFromMatrixPosition(camera.matrixWorld)
    this.root.worldToLocal(eye)
    const b = this.bounds
    const d = Math.hypot(Math.max(b.minX - eye.x, 0, eye.x - b.maxX), Math.max(b.minZ - eye.z, 0, eye.z - b.maxZ), Math.max(0, eye.y - 12))
    // A few metres' grace, so that nobody walking along the line sees it change to and fro.
    this.setNear(d < this.limit + (this.near ? 6 : 0))
  }

  setNear(near: boolean): void {
    if (near === this.near) return
    this.near = near
    for (const { id, mesh } of this.models) {
      if (MODELS[id].minor) mesh.visible = near
      else {
        mesh.geometry = this.kit.shape(id, near)
        mesh.castShadow = this.shadows && near
      }
    }
  }

  count(into: DistrictStats): void {
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return
      const g = o.geometry as THREE.BufferGeometry
      into.drawCalls++
      into.triangles += (g.getAttribute('position').count / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1)
    })
  }

  dispose(): void {
    for (const { mesh } of this.models) mesh.dispose()
    for (const g of this.own) g.dispose()
    this.root.removeFromParent()
    this.root.clear()
  }
}

const alive = new Set<DistrictStamp | OuterCityRing>()

const setView = (v: DistrictView): Required<DistrictView> => ({ quality: v.quality ?? 'high', shadows: v.shadows ?? true })

const place = (root: THREE.Object3D, o: Offset, lift: number): void => {
  root.position.set(o.x, o.y + lift, o.z)
  root.rotation.y = o.yaw
}

/** A district in the scene. Add `root`; call `update` each frame and `dispose` when it goes. */
export class DistrictStamp {
  readonly plan: DistrictPlan
  readonly root: THREE.Group
  private readonly kit: DistrictKit
  private readonly block: Block
  private gone = false

  constructor(plan: DistrictPlan, view: DistrictView = {}) {
    const v = setView(view)
    this.plan = plan
    this.kit = DistrictKit.take(plan.faction, v.quality, this)
    const w = plan.width / 2
    const d = plan.depth / 2
    this.block = new Block(this.kit, `district-${plan.kind}`, { minX: -w, maxX: w, minZ: -d, maxZ: d }, plan.items, plan.patches, plan.falls, [], v)
    this.root = this.block.root
    place(this.root, plan.offset, GROUND_LIFT)
    alive.add(this)
  }

  /** The ground it covers, in the frame its offset was given in. */
  get footprint(): Polygon {
    return footprintOf(this.plan)
  }

  update(dt: number, camera?: THREE.Object3D): void {
    if (this.gone) return
    this.kit.tick(dt, this)
    if (camera) this.look(camera)
  }

  look(camera: THREE.Object3D): void {
    this.root.updateWorldMatrix(true, false)
    this.block.look(camera)
  }

  /** Windows, lamps and coals: about 0.5 by day, 2 at night. Shared by every district of the faction. */
  setGlow(k: number): void {
    this.kit.materials.setGlow(k)
  }

  /** What stops a walker: polygons, as the base layout's solids are. */
  solids(id: string = this.plan.kind): DistrictSolid[] {
    return planSolids(this.plan, this.plan.offset, id)
  }

  /** Height of the ground; null off the district. */
  heightAt(x: number, z: number): number | null {
    return planHeightAt(this.plan, x, z)
  }

  stats(): DistrictStats {
    const s = { triangles: 0, drawCalls: 0 }
    this.block.count(s)
    return s
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.block.dispose()
    this.kit.give(this)
    alive.delete(this)
  }
}

/** The outer city: every district open at a tier, with the streets between them. */
export class OuterCityRing {
  readonly root = new THREE.Group()
  private readonly config: OuterRingConfig
  private readonly view: Required<DistrictView>
  private readonly kit: DistrictKit
  private readonly stamps = new Map<string, DistrictStamp>()
  private readonly street = new THREE.Group()
  private readonly sides: Block[] = []
  private paving: Block | null = null
  private now: OuterRingPlan
  private gone = false

  constructor(config: OuterRingConfig, view: DistrictView = {}) {
    this.config = config
    this.view = setView(view)
    this.now = planOuterCityRing(config)
    this.kit = DistrictKit.take(config.faction, this.view.quality, this)
    this.root.name = 'outer-city'
    this.street.name = 'outer-streets'
    place(this.street, this.now.offset, GROUND_LIFT)
    this.root.add(this.street)
    this.show()
    alive.add(this)
  }

  get plan(): OuterRingPlan {
    return this.now
  }

  /** The districts standing now, by the id of their place. */
  get districts(): ReadonlyMap<string, DistrictStamp> {
    return this.stamps
  }

  /** Opens (or closes) districts for another tier; the ones already standing are not touched. */
  setTier(tier: OuterTier): void {
    if (this.gone || tier === this.now.tier) return
    this.now = planOuterCityRing({ ...this.config, tier })
    this.show()
  }

  private show(): void {
    const { open, tier, patches, street, offset, outerHalf: o, coreHalf: r } = this.now
    const ids = new Set(open.map((s) => s.id))
    for (const [id, stamp] of this.stamps) {
      if (ids.has(id)) continue
      stamp.dispose()
      this.stamps.delete(id)
    }
    for (const s of open) {
      if (this.stamps.has(s.id)) continue
      const stamp = new DistrictStamp(s.plan, this.view)
      this.stamps.set(s.id, stamp)
      this.root.add(stamp.root)
    }
    this.paving?.dispose()
    this.paving = null
    this.street.visible = tier > 1
    if (tier === 1) return
    // The city itself and every standing district bring their own ground.
    const inner: Rect = { minX: -r, maxX: r, minZ: -r, maxZ: r }
    const holes = [inner, ...open.map((s) => localBounds(offset, footprintOf(s.plan)))]
    this.paving = new Block(this.kit, 'streets', { minX: -o, maxX: o, minZ: -o, maxZ: o }, [], patches, [], holes, this.view)
    this.street.add(this.paving.root)
    if (this.sides.length) return
    for (const items of street) {
      const xs = items.map((i) => i.x)
      const zs = items.map((i) => i.z)
      const b = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
      const side = new Block(this.kit, 'street-side', b, items, [], [], [], this.view)
      this.sides.push(side)
      this.street.add(side.root)
    }
  }

  update(dt: number, camera?: THREE.Object3D): void {
    if (this.gone) return
    this.kit.tick(dt, this)
    if (!camera) return
    this.root.updateWorldMatrix(true, false)
    for (const s of this.stamps.values()) s.look(camera)
    this.street.updateWorldMatrix(false, true)
    for (const s of this.sides) s.look(camera)
  }

  setGlow(k: number): void {
    this.kit.materials.setGlow(k)
  }

  solids(): DistrictSolid[] {
    const { street, offset, tier } = this.now
    const out = [...this.stamps].flatMap(([id, s]) => s.solids(id))
    if (tier > 1) street.forEach((items, i) => out.push(...planSolids({ items, barriers: [] }, offset, `street-${i}`)))
    return out
  }

  /** Height of the ground anywhere in the ring; null over the city inside it and beyond its edge. */
  heightAt(x: number, z: number): number | null {
    const { offset, coreHalf, tier, patches } = this.now
    if (tier === 1) return null
    for (const s of this.stamps.values()) {
      const y = s.heightAt(x, z)
      if (y !== null) return y
    }
    const p = toLocal(offset, x, z)
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < coreHalf) return null
    const y = patchHeight(patches, p.x, p.z)
    return y === null ? null : y + offset.y
  }

  stats(): DistrictStats {
    const s = { triangles: 0, drawCalls: 0 }
    const add = (o: DistrictStats): void => {
      s.triangles += o.triangles
      s.drawCalls += o.drawCalls
    }
    for (const d of this.stamps.values()) add(d.stats())
    if (this.street.visible) {
      this.paving?.count(s)
      for (const b of this.sides) b.count(s)
    }
    return s
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const s of this.stamps.values()) s.dispose()
    this.stamps.clear()
    this.paving?.dispose()
    for (const b of this.sides) b.dispose()
    this.root.removeFromParent()
    this.root.clear()
    this.kit.give(this)
    alive.delete(this)
  }
}

/** The ground a plan covers, where it stands. */
export function footprintOf(plan: DistrictPlan): Polygon {
  const w = plan.width / 2
  const d = plan.depth / 2
  return rectArea(plan.offset, { minX: -w, maxX: w, minZ: -d, maxZ: d })
}

function localBounds(o: Offset, area: Polygon): Rect {
  const pts = area.map((p) => toLocal(o, p.x, p.z))
  const xs = pts.map((p) => p.x)
  const zs = pts.map((p) => p.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** One district, planned and built. */
export function buildDistrictStamp(kind: DistrictStampKind, config: DistrictStampConfig, view?: DistrictView): DistrictStamp {
  return new DistrictStamp(planDistrictStamp(kind, config), view)
}

/** Every district round a city at a tier, planned and built. */
export function composeOuterCityRing(config: OuterRingConfig, view?: DistrictView): OuterCityRing {
  return new OuterCityRing(config, view)
}

/** Takes down one district or ring, or (given nothing) every one still standing, with all they share. */
export function dispose(target?: DistrictStamp | OuterCityRing): void {
  if (target) target.dispose()
  // Rings first: they take their own districts with them.
  else for (const t of [...alive].sort((a) => (a instanceof OuterCityRing ? -1 : 1))) t.dispose()
}
