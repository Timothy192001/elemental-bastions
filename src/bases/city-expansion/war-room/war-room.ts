// The Citadel's War Room: a walled court with the War Table in its middle, the Trophy Hall across the back and the four
// factions' showcases along its sides. What stands still is one mesh a material, what there is several of is instanced,
// and there are no lights of its own, so putting one up or taking it down never makes the renderer rebuild a shader.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import { buildCourt, courtFloor, fires, galeRings } from './build.ts'
import { cityFromLayout, type TacticalCity } from './city.ts'
import { COURT, HERE, spotOfZone, warRoomColliders, warRoomLayout, warRoomPoints, type Placement, type WarRoomLayout, type WarRoomSpot } from './layout.ts'
import { WarRoomMaterials } from './materials.ts'
import { newStatus, trophyReport, type WarRoomStatus } from './rules.ts'
import { Builder, mergedParts, type MatId } from './shapes.ts'
import { TacticalTable } from './tactical-table.ts'
import { TrophyShelf } from './trophies.ts'
import { createWarRoomUI, type WarRoomUI } from './ui.ts'

export interface WarRoomOptions {
  faction: FactionId
  /** The same seed gives the same War Room; another one a sister to it. Default 1. */
  seed?: number
  /** Its middle in the city, and the way its entrance looks (0: +z). */
  position?: { x: number; y?: number; z: number }
  yaw?: number
  /** 'low' for phones: smaller pictures, plainer edges, no small pieces in the shadow map. */
  detail?: 'high' | 'low'
  /** The city on the War Table. Left out: the faction's starter base for this seed. */
  city?: TacticalCity
  /** Where army, defense and trophies are read from, whenever `refresh` is called and as the panel opens. */
  read?: () => WarRoomStatus
  /** Where the panel goes; the page's body by default. null: no panel. */
  uiParent?: HTMLElement | null
  onOpen?: () => void
  onClose?: () => void
}

export interface WarRoomInfo { readonly meshes: number; readonly triangles: number; readonly instances: number }

export class WarRoomModule {
  /** Put this in the scene. */
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  readonly layout: WarRoomLayout
  readonly placement: Placement
  /** In the city's coordinates, for `BaseWalker`. */
  readonly colliders: readonly PolyCollider[]
  readonly interactions: readonly InteractionPoint[]
  readonly table: TacticalTable
  /** null when none was asked for, and outside a page. */
  readonly ui: WarRoomUI | null
  private readonly materials: WarRoomMaterials
  private readonly trophies: TrophyShelf
  private readonly rings: THREE.Object3D[] = []
  private readonly read: (() => WarRoomStatus) | undefined
  private now: WarRoomStatus
  private time = 0
  private gone = false

  constructor(o: WarRoomOptions) {
    this.faction = o.faction
    this.seed = (o.seed ?? 1) >>> 0
    const low = o.detail === 'low'
    this.layout = warRoomLayout(this.faction, this.seed)
    this.placement = { ...HERE, x: o.position?.x ?? 0, z: o.position?.z ?? 0, yaw: o.yaw ?? 0 }
    this.colliders = warRoomColliders(this.layout, this.placement)
    this.interactions = warRoomPoints(this.layout, this.placement)
    this.read = o.read
    this.now = o.read?.() ?? newStatus()
    this.group.name = `war-room-${this.faction}-${this.seed}`
    this.group.position.set(this.placement.x, o.position?.y ?? 0, this.placement.z)
    this.group.rotation.y = this.placement.yaw
    this.materials = new WarRoomMaterials(this.faction, low)
    this.build(low)
    this.trophies = new TrophyShelf(this.layout, this.materials)
    this.group.add(this.trophies.group)
    this.table = new TacticalTable(this.faction, this.seed, this.materials, low)
    this.table.group.position.y = COURT.tableH - 0.055
    this.group.add(this.table.group)
    this.table.set(o.city ?? cityFromLayout(starterBaseLayout(this.faction, this.seed), this.now.defense.turretsTotal), this.now, false)
    this.trophies.show(trophyReport(this.now.trophies).places)
    this.ui = o.uiParent === null || typeof document === 'undefined'
      ? null
      : createWarRoomUI({
          faction: this.faction, parent: o.uiParent, read: () => this.status, city: () => this.table.city,
          onOpen: () => { this.refresh(); o.onOpen?.() }, onClose: o.onClose,
        })
  }

  get status(): WarRoomStatus { return this.now }

  private build(low: boolean): void {
    const b = new Builder(this.seed ^ 0x3c6ef372, low)
    buildCourt(b, this.layout)
    const burning = fires(this.layout)
    /** Lamplight at a point; `n` is the way its surface faces. */
    const light = (x: number, y: number, z: number, n: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null, i: number): number => {
      let sum = 0
      for (const l of burning) {
        const dx = l.x - x, dy = l.y + 0.45 - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz
        if (d2 > 60) continue
        const face = n ? (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / Math.sqrt(d2 + 0.01) : 0.6
        sum += (Math.max(0, face * 0.75 + 0.25) * l.size * 3.6 * (1 - d2 / 60) ** 2) / (d2 + 0.8)
      }
      return Math.min(2.2, sum)
    }
    const lamplit = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      const p = g.getAttribute('position'), n = g.getAttribute('normal')
      const a = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) a[i] = light(p.getX(i), p.getY(i), p.getZ(i), n, i)
      return g.setAttribute('aLamp', new THREE.BufferAttribute(a, 1))
    }
    const finish = (mesh: THREE.Mesh, mat: MatId): void => {
      mesh.castShadow = mat !== 'glow' && mat !== 'gem'
      mesh.receiveShadow = mat !== 'glow'
      mesh.matrixAutoUpdate = false
      this.group.add(mesh)
    }
    const floor = new THREE.Mesh(lamplit(courtFloor()), this.materials.of.paving)
    floor.name = 'war-paving'
    floor.position.y = 0.012
    floor.receiveShadow = true
    this.group.add(floor)
    for (const [mat, g] of b.merged()) {
      const mesh = new THREE.Mesh(mat === 'glow' || mat === 'gem' ? g : lamplit(g), this.materials.of[mat])
      mesh.name = `war-${mat}`
      finish(mesh, mat)
    }
    const at = new THREE.Vector3()
    for (const [name, p] of b.props) for (const [mat, g] of mergedParts(p.parts)) {
      const mesh = new THREE.InstancedMesh(g, this.materials.of[mat], p.at.length)
      mesh.name = `war-${name}-${mat}`
      const lamp = new Float32Array(p.at.length)
      p.at.forEach((m, i) => { mesh.setMatrixAt(i, m); at.setFromMatrixPosition(m); lamp[i] = Math.min(0.9, light(at.x, 1.2, at.z, null, 0)) })
      g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(lamp, 1))
      mesh.computeBoundingSphere()
      finish(mesh, mat)
    }

    const plane = new THREE.PlaneGeometry(0.95, 1.25, 1, 1).translate(0, 0.56, 0)
    plane.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(burning.map((_, i) => (i * 0.37) % 1)), 1))
    const flames = new THREE.InstancedMesh(plane, this.materials.flame, burning.length)
    flames.name = 'war-flames'
    burning.forEach((f, i) => flames.setMatrixAt(i, new THREE.Matrix4().makeScale(f.size, f.size, f.size).setPosition(f.x, f.y, f.z)))
    flames.computeBoundingSphere()
    flames.renderOrder = 2
    this.group.add(flames)

    const gale = this.layout.showcases.find((s) => s.faction === 'gale')
    if (gale) {
      let into: THREE.Object3D = this.group
      galeRings().forEach((g, i) => {
        g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(0.3), 1))
        const ring = new THREE.Mesh(g, this.materials.of.metal)
        ring.name = `war-gale-ring-${i}`
        ring.castShadow = !low
        if (!i) ring.position.set(gale.x + Math.sin(gale.yaw) * 0.36, 1.19, gale.z + Math.cos(gale.yaw) * 0.36)
        into.add(ring)
        this.rings.push(ring)
        into = ring
      })
    }
  }

  /** Reads army, defense and trophies again and shows them. */
  refresh(): void {
    if (this.read) this.setStatus(this.read())
  }

  setStatus(status: WarRoomStatus): void {
    if (this.gone) return
    this.now = status
    if (this.table.city) this.table.set(this.table.city, status, false)
    this.trophies.show(trophyReport(status.trophies).places)
    if (this.ui?.isOpen) this.ui.refresh()
  }

  /** The city changed: the table is set out anew. */
  setCity(city: TacticalCity, animate = true): void {
    if (this.gone) return
    this.table.set(city, this.now, animate)
    if (this.ui?.isOpen) this.ui.refresh()
  }

  /** What the walker's `onInteract` gives. True: it was one of the War Room's. */
  interact(zoneId: string): boolean {
    const spot = spotOfZone(zoneId)
    if (!spot) return false
    this.open(spot)
    return true
  }
  open(spot?: WarRoomSpot): void { if (!this.gone) this.ui?.open(spot) }
  close(): void { this.ui?.close() }

  /** 1 by day, 0 at night, when the braziers light the court. */
  setDaylight(day: number): void { this.materials.daylight.value = Math.min(1, Math.max(0, day)) }

  update(dt: number): void {
    if (this.gone) return
    const step = Math.min(0.1, Math.max(0, dt))
    this.time += step
    this.materials.update(this.time)
    this.table.update(step)
    this.rings.forEach((r, i) => { if (i % 2) r.rotation.x = this.time * (0.5 + i * 0.13) + 0.6; else r.rotation.y = this.time * (0.42 + i * 0.2) + 0.4 })
  }

  info(): WarRoomInfo {
    let meshes = 0, triangles = 0, instances = 0
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return
      const g = o.geometry as THREE.BufferGeometry
      const n = o instanceof THREE.InstancedMesh ? o.count : 1
      meshes++
      if (o instanceof THREE.InstancedMesh) instances += n
      triangles += ((g.getIndex()?.count ?? g.getAttribute('position').count) / 3) * n
    })
    return { meshes, triangles, instances }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.ui?.destroy()
    this.table.dispose()
    this.trophies.dispose()
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose()
    })
    this.group.removeFromParent()
    this.group.clear()
    this.materials.dispose()
  }
}

export function createWarRoom(o: WarRoomOptions): WarRoomModule {
  return new WarRoomModule(o)
}
