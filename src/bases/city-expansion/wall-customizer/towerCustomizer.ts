// The fortress itself: walls, towers, roofs, beacons, banners, cannons and war gate, built from a base's layout in one look
// and rebuilt part by part when that look changes. The city and the editor's picture both show one of these.
import { Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, type BufferGeometry } from 'three'
import type { BaseLayout } from '../../layout/index.ts'
import { clamp } from '../../core/index.ts'
import { planFortress, type FortPlan, type Spot } from './fortPlan.ts'
import { Mason } from './mason.ts'
import { createFortMaterials, type FortMaterial, type FortMaterials } from './materials.ts'
import { buildDoor, buildGatehouse, buildMerlon, buildWalls, merlonSpots } from './wallParts.ts'
import { BEACON_LIGHT, beaconSpots, breadthOf, buildBeacon, buildCannon, buildRoofs, buildTowers, crownSpots } from './towerParts.ts'
import type { WallCustomizer } from './wallStyleStore.ts'
import { cannonOf, glowOf, threadOf, type StyleField, type WallStyle } from './wallStylePresets.ts'

export type FortQuality = 'low' | 'medium' | 'high'
const QUALITY: Readonly<Record<FortQuality, { picture: number; round: number }>> = {
  low: { picture: 256, round: 16 }, medium: { picture: 512, round: 28 }, high: { picture: 1024, round: 40 },
}

export const FORT_PARTS = ['walls', 'battlements', 'gate', 'towers', 'roofs', 'beacons', 'banners', 'cannons'] as const
export type FortPart = (typeof FORT_PARTS)[number]

/** Which choices each part's shape or vertex colours depend on. The rest only reach the materials. */
export const PART_FIELDS: Readonly<Record<FortPart, readonly StyleField[]>> = {
  walls: ['masonry', 'thread'],
  battlements: ['battlement', 'tower'],
  gate: ['gate', 'masonry', 'thread'],
  towers: ['tower', 'masonry'],
  roofs: ['roof', 'roofTone', 'tower', 'thread'],
  beacons: ['beacon', 'glow', 'thread', 'roof'],
  banners: ['tower', 'thread'],
  cannons: ['cannon', 'glow'],
}

export interface FortressOptions {
  layout: Pick<BaseLayout, 'walls' | 'solids'>
  style: WallStyle
  /** 'medium' by default; use 'low' on phones. */
  quality?: FortQuality
  shadows?: boolean
}

export class Fortress {
  /** In the layout's own metres, its ground at y = 0: put it where the base stands. */
  readonly root = new Group()
  readonly plan: FortPlan
  private readonly materials: FortMaterials
  private readonly parts = {} as Record<FortPart, Group>
  private readonly round: number
  private readonly shadows: boolean
  private worn: WallStyle
  private doors: Group[] = []
  private open = 0
  private readonly undo: (() => void)[] = []

  constructor(options: FortressOptions) {
    const q = QUALITY[options.quality ?? 'medium']
    this.round = q.round
    this.shadows = options.shadows ?? true
    this.plan = planFortress(options.layout)
    this.worn = options.style
    this.materials = createFortMaterials(options.style, q.picture)
    this.root.name = 'wall-fortress'
    for (const part of FORT_PARTS) {
      const g = (this.parts[part] = new Group())
      g.name = part
      this.root.add(g)
      this.build(part)
    }
  }

  get style(): WallStyle { return this.worn }

  /** Wears another look: only the parts it changes are built again. */
  restyle(style: WallStyle): void {
    const was = this.worn
    if (style.faction !== was.faction) throw new Error('A fortress keeps its faction: make a new one')
    this.worn = style
    this.materials.wear(style)
    for (const part of FORT_PARTS) if (PART_FIELDS[part].some((f) => was[f] !== style[f])) this.build(part)
  }

  /** Follows a player's choices from now on, until it is disposed of. */
  follow(customizer: WallCustomizer): this {
    this.restyle(customizer.style)
    this.undo.push(customizer.onChange((s) => this.restyle(s)))
    return this
  }

  /** Once a frame: banners and beacons move. */
  update(dt: number): void {
    this.materials.time.value += clamp(dt, 0, 0.1)
  }

  /** The war gate, 0 shut to 1 open: doors swing into the base, a lattice goes up. */
  setGate(open: number): void {
    this.open = clamp(open, 0, 1)
    const { gate } = this.plan
    const rises = this.worn.gate === 'lattice'
    this.doors.forEach((d, i) => {
      d.position.y = rises ? this.open * (gate.arch - 0.5) : 0
      d.rotation.y = rises ? 0 : (i ? -1 : 1) * this.open * 1.45
    })
  }

  /** The drawn part under a mesh that a ray has hit. */
  partOf(hit: { parent: unknown } | null): FortPart | null {
    for (let o = hit as { name?: string; parent: unknown } | null; o; o = o.parent as typeof o) {
      if (this.parts[o.name as FortPart] === (o as unknown)) return o.name as FortPart
    }
    return null
  }

  info(): { calls: number; triangles: number } {
    let calls = 0, triangles = 0
    this.root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const g = o.geometry as BufferGeometry
      calls++
      triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * (o instanceof InstancedMesh ? o.count : 1)
    })
    return { calls, triangles }
  }

  dispose(): void {
    for (const stop of this.undo.splice(0)) stop()
    for (const part of FORT_PARTS) this.clear(part)
    this.root.removeFromParent()
    this.materials.dispose()
  }

  private clear(part: FortPart): void {
    this.parts[part].traverse((o) => {
      if (!(o instanceof Mesh)) return
      ;(o.geometry as BufferGeometry).dispose()
      if (o instanceof InstancedMesh) o.dispose()
    })
    this.parts[part].clear()
  }

  private build(part: FortPart): void {
    this.clear(part)
    const { plan, worn: style } = this
    const to = this.parts[part]
    const m = new Mason()
    const glow = glowOf(style).color
    if (part === 'walls') buildWalls(m, plan, style)
    else if (part === 'towers') buildTowers(m, plan, style, this.round)
    else if (part === 'roofs') buildRoofs(m, plan, style, this.round)
    else if (part === 'battlements') {
      buildMerlon(m, style.battlement)
      return this.repeat(to, m, [...merlonSpots(plan), ...crownSpots(plan, style.tower)])
    } else if (part === 'cannons') {
      buildCannon(m, cannonOf(style), style.faction, glow)
      return this.repeat(to, m, plan.cannons)
    } else if (part === 'beacons') {
      buildBeacon(m, style, glow)
      const spots = beaconSpots(plan, style)
      this.repeat(to, m, spots)
      const at = BEACON_LIGHT[style.beacon]
      const flames = spots.map((s) => ({ ...s, y: s.y + at.y * s.size, size: s.size * at.size }))
      this.stamp(to, new PlaneGeometry(1.6, 2.05).translate(0, 0.475, 0), 'light', flames)
      return
    } else if (part === 'banners') return this.hang(to, m)
    else return this.hangGate(to, m)
    this.show(to, m)
  }

  private mesh(g: BufferGeometry, kind: FortMaterial): Mesh {
    const mesh = new Mesh(g, this.materials.all[kind])
    mesh.castShadow = this.shadows
    mesh.receiveShadow = true
    return mesh
  }

  private show(to: Group, m: Mason): void {
    for (const [kind, g] of m.done()) to.add(this.mesh(g, kind))
  }

  private repeat(to: Group, m: Mason, spots: readonly (Spot & { size?: number })[]): void {
    for (const [kind, g] of m.done()) this.stamp(to, g, kind, spots)
  }

  private stamp(to: Group, g: BufferGeometry, kind: FortMaterial, spots: readonly (Spot & { size?: number })[]): void {
    const mesh = new InstancedMesh(g, this.materials.all[kind], spots.length)
    const up = new Vector3(0, 1, 0), q = new Quaternion(), at = new Vector3(), k = new Vector3(), mat = new Matrix4()
    spots.forEach((s, i) => mesh.setMatrixAt(i, mat.compose(at.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), k.setScalar(s.size ?? 1))))
    mesh.castShadow = this.shadows && kind !== 'light'
    mesh.receiveShadow = kind !== 'light'
    if (kind === 'light') mesh.renderOrder = 2
    mesh.computeBoundingSphere()
    to.add(mesh)
  }

  private hang(to: Group, m: Mason): void {
    const { plan, worn: style } = this
    const spots = plan.banners.map((b) => {
      const t = plan.towers.find((k) => k.id === b.tower)
      const out = t ? breadthOf(style.tower, t) + 0.24 : 0
      return { x: b.x + Math.sin(b.yaw) * out, y: b.y, z: b.z + Math.cos(b.yaw) * out, yaw: b.yaw, size: b.width }
    })
    const metal = threadOf(style).color
    // the rod, its two brackets and its knobs, for a cloth one metre wide
    m.box('wood', 1.16, 0.05, 0.05, 0x5d4028, 0, 0.015, 0.02)
    for (const s of [-1, 1]) {
      m.box('metal', 0.07, 0.09, 0.09, metal, s * 0.6, 0.015, 0.02)
      m.box('metal', 0.04, 0.05, 0.2, 0x4a4c52, s * 0.42, 0.03, -0.06)
    }
    this.repeat(to, m, spots)
    this.stamp(to, new PlaneGeometry(1, 2, 6, 14).translate(0, -1, 0.03), 'cloth', spots)
  }

  private hangGate(to: Group, m: Mason): void {
    const { plan, worn: style } = this
    buildGatehouse(m, plan, style)
    this.show(to, m)
    const g = plan.gate
    const lattice = style.gate === 'lattice'
    this.doors = [0, 1].map((right) => {
      const d = new Group()
      const leaf = new Mason()
      buildDoor(leaf, g, style)
      for (const [kind, geo] of leaf.done()) d.add(this.mesh(right ? mirrored(geo) : geo, kind))
      if (style.gate === 'crested') {
        const half = new PlaneGeometry(0.95, 1.9).translate(-0.475, 0, 0)
        const uv = half.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + right) / 2)
        if (right) half.translate(0.95, 0, 0)
        d.add(this.mesh(half.translate(right ? -g.width / 2 : g.width / 2, 3.15, 0.345), 'crest'))
      }
      d.position.set(g.x + (right ? 1 : -1) * (g.width / 2), 0, g.z + (lattice ? g.depth / 2 - 0.9 : -g.depth / 2 + 0.55))
      to.add(d)
      return d
    })
    this.setGate(this.open)
  }
}

/** The same shape seen in a mirror across x = 0. */
function mirrored(g: BufferGeometry): BufferGeometry {
  g.scale(-1, 1, 1)
  for (const a of Object.values(g.attributes)) {
    const arr = a.array, n = a.itemSize
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < n; k++) {
      const p = (i + 1) * n + k, q = (i + 2) * n + k
      ;[arr[p], arr[q]] = [arr[q], arr[p]]
    }
  }
  return g
}

/** A fortress for a base's city. Add its `root` where the base stands and call `update` once a frame. */
export function createFortress(options: FortressOptions): Fortress {
  return new Fortress(options)
}
