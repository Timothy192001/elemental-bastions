// Many buildings at once: every copy of a shape goes out in one set of draw calls, plainer the farther it is
// from the player. The same lots with another faction are the same district in that faction's look.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { Point } from '../../layout/geometry.ts'
import { metaOf, partMaterial, releaseShape, setGlow, solidsAt, takeShape, type BuildingMeta } from './building.ts'
import { DETAILS, resolveSpec, specKey, type BuildingOptions, type BuildingSpec, type PrefabId } from './spec.ts'
import { clothClock, glowMaterial } from './surfaces.ts'
import type { BuildingTheme } from './themes.ts'

export interface DistrictLot {
  prefab: PrefabId
  x: number
  z: number
  /** Ground height. */
  y?: number
  /** Which way the front looks (0 = +Z). */
  yaw?: number
  floors?: number
  scale?: number
  variant?: number
  /** Left out, the lot shares the district's seed, and so its geometry with every like lot. */
  seed?: number
}

export interface DistrictOptions {
  faction: FactionId
  seed?: number
  theme?: Partial<BuildingTheme>
  lots: readonly DistrictLot[]
  /** Metres from the viewer to a building's middle past which it is drawn 'mid' and 'far' (once `update` is called). */
  ranges?: readonly [mid: number, far: number]
}

export interface PlacedBuilding {
  lot: DistrictLot
  /** In the building's own frame. */
  meta: BuildingMeta
  /** In the district's frame. */
  door: { position: THREE.Vector3; yaw: number }
  solids: { area: Point[]; height: number }[]
}

/** Metres a building must come nearer than its range before it is drawn better again. */
const BACK = 3

interface Batch {
  /** One for each of `DETAILS`. */
  specs: BuildingSpec[]
  /** For each level, one mesh for each part. */
  meshes: THREE.InstancedMesh[][]
  at: THREE.Matrix4[]
  tone: THREE.Color[]
  level: number[]
}

export class BuildingDistrict extends THREE.Group {
  readonly buildings: readonly PlacedBuilding[]
  private readonly batches: Batch[] = []
  private readonly glow = glowMaterial()
  private readonly ranges: readonly [number, number]
  private readonly eye = new THREE.Vector3()
  private gone = false

  constructor(o: DistrictOptions) {
    super()
    this.name = 'building-district'
    this.ranges = o.ranges ?? [24, 60]
    const r = makeRng((o.seed ?? 1) ^ 0x51f7)
    const byKey = new Map<string, Batch>()
    const up = new THREE.Vector3(0, 1, 0)
    const placed: PlacedBuilding[] = []
    const lots = o.lots.map((lot) => {
      const options: BuildingOptions = { faction: o.faction, theme: o.theme, seed: lot.seed ?? o.seed, floors: lot.floors, scale: lot.scale, variant: lot.variant }
      const near = resolveSpec(lot.prefab, options)
      const key = specKey(near)
      let b = byKey.get(key)
      if (!b) {
        b = { specs: DETAILS.map((detail) => ({ ...near, detail })), meshes: DETAILS.map(() => []), at: [], tone: [], level: [] }
        byKey.set(key, b)
        this.batches.push(b)
      }
      const yaw = lot.yaw ?? 0
      const turn = new THREE.Quaternion().setFromAxisAngle(up, yaw)
      const spot = new THREE.Vector3(lot.x, lot.y ?? 0, lot.z)
      b.at.push(new THREE.Matrix4().compose(spot, turn, new THREE.Vector3().setScalar(near.scale)))
      // Neighbours of one shape have weathered a little differently.
      b.tone.push(new THREE.Color().setScalar(0.88 + 0.12 * r()))
      b.level.push(0)
      return { lot, near, turn, spot, yaw }
    })
    for (const b of this.batches) {
      b.specs.forEach((spec, level) => {
        for (const [part, g] of takeShape(spec).parts) {
          const m = new THREE.InstancedMesh(g, partMaterial(part, spec.theme, this.glow), b.at.length)
          m.name = `${spec.prefab}:${part}`
          m.castShadow = part !== 'glow' && level < 2
          m.receiveShadow = level < 2
          b.meshes[level].push(m)
          this.add(m)
        }
      })
      this.fill(b)
    }
    for (const { lot, near, turn, spot, yaw } of lots) {
      const meta = metaOf(near, takeShape(near))
      releaseShape(near)
      placed.push({
        lot,
        meta,
        door: { position: meta.door.position.clone().applyQuaternion(turn).add(spot), yaw: yaw + meta.door.yaw },
        solids: solidsAt(meta, lot.x, lot.z, yaw),
      })
    }
    this.buildings = placed
  }

  private fill(b: Batch): void {
    b.meshes.forEach((meshes, level) => {
      const show = b.level.flatMap((l, i) => (l === level ? [i] : []))
      for (const m of meshes) {
        show.forEach((from, to) => {
          m.setMatrixAt(to, b.at[from])
          m.setColorAt(to, b.tone[from])
        })
        m.count = show.length
        m.visible = show.length > 0
        m.instanceMatrix.needsUpdate = true
        if (m.instanceColor) m.instanceColor.needsUpdate = true
        if (show.length) m.computeBoundingSphere()
      }
    })
  }

  /** Call now and then (every frame is fine) with the camera's place in the world: distant buildings get plainer models.
   *  With a clock (seconds) their cloth stirs in the wind. */
  update(eye: THREE.Vector3, time?: number): void {
    if (time !== undefined) clothClock.value = time
    this.worldToLocal(this.eye.copy(eye))
    for (const b of this.batches) {
      let changed = false
      b.at.forEach((m, i) => {
        const d = Math.hypot(m.elements[12] - this.eye.x, m.elements[14] - this.eye.z)
        const now = b.level[i]
        const level = this.ranges.filter((r, l) => d > r - (now > l ? BACK : 0)).length
        if (level === now) return
        b.level[i] = level
        changed = true
      })
      if (changed) this.fill(b)
    }
  }

  /** 0 is day, 1 night. */
  setNight(level: number | boolean): void {
    setGlow(this.glow, Number(level))
  }

  /** Draw calls now, without shadows or culling. */
  get drawCalls(): number {
    return this.batches.reduce((n, b) => n + b.meshes.flat().filter((m) => m.visible).length, 0)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.removeFromParent()
    for (const b of this.batches) {
      for (const m of b.meshes.flat()) m.dispose()
      for (const spec of b.specs) releaseShape(spec)
    }
    this.glow.dispose()
  }
}

export function createDistrict(options: DistrictOptions): BuildingDistrict {
  return new BuildingDistrict(options)
}
