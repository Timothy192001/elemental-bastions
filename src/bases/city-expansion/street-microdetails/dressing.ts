// Draws a dressing: one instanced mesh per prop, variant and level, all on the faction's one material.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { FACTION_PROPS, FLIES, MICRO_PROPS, VARIANTS, WIND_DIR } from './catalog.ts'
import { microGeometry } from './factionMicroProps.ts'
import { makeMicroMaterial, type MicroMaterial } from './material.ts'
import { microSolids, scatterDistricts, type PlacedDistrict } from './scatter.ts'
import type { MicroPlacement, MicroSolid } from './types.ts'

export type MicroQuality = 'low' | 'medium' | 'high'

/** Pixels to a surface; metres out to which a prop is drawn in full, and drawn at all. */
export const MICRO_QUALITY: Readonly<Record<MicroQuality, { texture: number; full: number; far: number; shadows: boolean }>> = {
  low: { texture: 256, full: 11, far: 48, shadows: false },
  medium: { texture: 256, full: 17, far: 75, shadows: true },
  high: { texture: 512, full: 26, far: 120, shadows: true },
}

/** Past `full`, a prop has to come this much nearer before it is drawn in full again. */
const HOLD = 1.5
/** How much further than itself a prop's shadow is taken to reach. */
const SHADOW_REACH = 4

/** What every dressing of one faction and quality shares. */
class Library {
  readonly look: MicroMaterial
  users = 0
  private readonly shapes = new Map<string, THREE.BufferGeometry>()
  constructor(faction: FactionId, quality: MicroQuality) {
    this.look = makeMicroMaterial(faction, MICRO_QUALITY[quality].texture)
  }
  shape(prop: MicroPlacement['prop'], variant: number, near: boolean): THREE.BufferGeometry {
    const key = `${prop}/${variant}/${near}`
    let g = this.shapes.get(key)
    if (!g) this.shapes.set(key, (g = microGeometry(prop, variant, near)))
    return g
  }
  dispose(): void {
    for (const g of this.shapes.values()) g.dispose()
    this.look.dispose()
  }
}

const libraries = new Map<string, Library>()

export interface MicroDetailsOptions {
  faction: FactionId
  placements: readonly MicroPlacement[]
  quality?: MicroQuality
  /** Cast shadows; by quality unless given. */
  shadows?: boolean
}

export interface MicroStats {
  props: number
  /** Drawn last time, after distance and view. */
  drawn: number
  calls: number
  triangles: number
}

interface Batch {
  near: THREE.InstancedMesh
  far: THREE.InstancedMesh
}

interface Item {
  batch: Batch
  matrix: THREE.Matrix4
  centre: THREE.Vector3
  radius: number
  tone: number
  isNear: boolean
}

const frustum = new THREE.Frustum()
const viewProjection = new THREE.Matrix4()
const eye = new THREE.Vector3()
const ball = new THREE.Sphere()
const tone = new THREE.Color()

export class StreetMicroDetails {
  readonly root = new THREE.Group()
  readonly placements: readonly MicroPlacement[]
  private readonly key: string
  private readonly lib: Library
  private readonly batches: Batch[] = []
  private readonly items: Item[] = []
  private readonly full: number
  private readonly far: number
  private readonly castShadows: boolean
  private readonly last = new Float64Array(33)
  private gone = false

  constructor(o: MicroDetailsOptions) {
    const quality = o.quality ?? 'medium'
    const q = MICRO_QUALITY[quality]
    this.full = q.full
    this.far = q.far
    this.castShadows = o.shadows ?? q.shadows
    this.placements = o.placements
    for (const p of o.placements) if (MICRO_PROPS[p.prop].faction !== o.faction) throw new Error(`${p.prop} is not a ${o.faction} prop`)
    this.key = `${o.faction}/${quality}`
    let lib = libraries.get(this.key)
    if (!lib) libraries.set(this.key, (lib = new Library(o.faction, quality)))
    lib.users++
    this.lib = lib
    this.root.name = `street-micro-${o.faction}`

    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    for (const info of FACTION_PROPS[o.faction]) {
      for (let variant = 0; variant < VARIANTS; variant++) {
        const mine = o.placements.filter((p) => p.prop === info.id && p.variant % VARIANTS === variant)
        if (!mine.length) continue
        const batch: Batch = { near: this.mesh(info.id, variant, true, mine.length), far: this.mesh(info.id, variant, false, mine.length) }
        this.batches.push(batch)
        const sphere = batch.near.geometry.boundingSphere!
        const downwind = FLIES.includes(info.id) ? Math.atan2(-WIND_DIR[1], WIND_DIR[0]) : null
        for (const p of mine) {
          const matrix = new THREE.Matrix4().compose(at.set(p.x, p.y, p.z), turn.setFromAxisAngle(up, downwind ?? p.yaw), size.set(p.stretch * p.scale, p.scale, p.scale))
          this.items.push({
            batch, matrix, centre: sphere.center.clone().applyMatrix4(matrix),
            // Room for what the wind does with it.
            radius: sphere.radius * p.scale * Math.max(1, p.stretch) + 0.25,
            tone: p.tone, isNear: false,
          })
        }
      }
    }
    this.fill(null)
  }

  private mesh(prop: MicroPlacement['prop'], variant: number, near: boolean, n: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.lib.shape(prop, variant, near), this.lib.look.material, n)
    m.name = `${prop}-${variant}-${near ? 'near' : 'far'}`
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)
    m.customDepthMaterial = this.lib.look.depth
    // What lies flat has no shadow worth drawing.
    m.castShadow = this.castShadows && MICRO_PROPS[prop].role !== 'flat'
    m.receiveShadow = true
    // Each copy is checked against the view on its own, in `fill`.
    m.frustumCulled = false
    m.matrixAutoUpdate = false
    this.root.add(m)
    return m
  }

  /** Sort every prop into full, plain or not drawn, from where the camera is. */
  private fill(camera: THREE.Camera | null): void {
    for (const b of this.batches) b.near.count = b.far.count = 0
    if (camera) eye.setFromMatrixPosition(camera.matrixWorld)
    const rw = this.root.matrixWorld
    for (const it of this.items) {
      let near = false
      if (camera) {
        ball.center.copy(it.centre).applyMatrix4(rw)
        const d = Math.max(0, ball.center.distanceTo(eye) - it.radius)
        near = d < (it.isNear ? this.full + HOLD : this.full)
        it.isNear = near
        ball.radius = it.radius + (this.castShadows ? SHADOW_REACH : 0)
        // Small things go before tall ones.
        if (d > Math.min(this.far, 26 + it.radius * 30) || !frustum.intersectsSphere(ball)) continue
      }
      const m = near ? it.batch.near : it.batch.far
      const i = m.count++
      m.setMatrixAt(i, it.matrix)
      m.setColorAt(i, tone.setScalar(it.tone))
    }
    for (const b of this.batches) for (const m of [b.near, b.far]) {
      m.visible = m.count > 0
      if (!m.visible) continue
      for (const a of [m.instanceMatrix, m.instanceColor!]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, m.count * a.itemSize)
        a.needsUpdate = true
      }
    }
  }

  /** Each frame, once the camera has moved. `time` in seconds; without a camera everything is drawn plain. */
  update(time: number, camera?: THREE.Camera): void {
    // Kept small: the shader's sines lose their grip on big numbers on a phone.
    this.lib.look.uniforms.uTime.value = time % 3600
    if (!camera || this.gone) return
    camera.updateMatrixWorld()
    this.root.updateWorldMatrix(true, false)
    // A camera that stands still costs nothing.
    let moved = false
    const { last } = this
    const same = (e: ArrayLike<number>, at: number): void => {
      for (let i = 0; i < 16; i++) if (Math.abs(last[at + i] - e[i]) > 1e-5) { moved = true; last[at + i] = e[i] }
    }
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    same(viewProjection.elements, 0)
    same(this.root.matrixWorld.elements, 16)
    if (!moved && last[32] === 1) return
    last[32] = 1
    frustum.setFromProjectionMatrix(viewProjection)
    this.fill(camera)
  }

  /** How brightly lamps, coals and ice shine: about 1 by day, 2 at night. Shared by every dressing of this faction and quality. */
  setGlow(k: number): void {
    this.lib.look.uniforms.uGlow.value = k
  }

  /** How hard the wind blows: 1 a fresh breeze, 0 still, up to about 1.5. Shared as `setGlow` is. */
  setWind(strength: number): void {
    this.lib.look.uniforms.uWind.value.z = strength
  }

  /** What a walker bumps into, in the root's own frame. */
  solids(): MicroSolid[] {
    return microSolids(this.placements)
  }

  stats(): MicroStats {
    const s: MicroStats = { props: this.items.length, drawn: 0, calls: 0, triangles: 0 }
    for (const b of this.batches) for (const m of [b.near, b.far]) {
      if (!m.count) continue
      s.drawn += m.count
      s.calls++
      s.triangles += (m.count * m.geometry.index!.count) / 3
    }
    return s
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.root.removeFromParent()
    for (const b of this.batches) { b.near.dispose(); b.far.dispose() }
    if (--this.lib.users > 0) return
    this.lib.dispose()
    libraries.delete(this.key)
  }
}

/** A whole city's districts dressed and drawn as one set. */
export function dressDistricts(
  districts: readonly PlacedDistrict[],
  o: { faction: FactionId; seed: number; density?: number; quality?: MicroQuality; shadows?: boolean },
): StreetMicroDetails {
  return new StreetMicroDetails({ faction: o.faction, placements: scatterDistricts(districts, o), quality: o.quality, shadows: o.shadows })
}
