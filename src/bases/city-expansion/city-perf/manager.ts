// The city's performance manager: decides each frame, for everything registered with it, what is in view, how detailed
// it is drawn, and how far detail reaches so the whole stays inside the budget and the frame rate up.
import { Box3, Group, InstancedMesh, Matrix4, Sphere, type Camera, type Material, type Mesh, type Object3D, type Vector3 } from 'three'
import type { FactionId } from '../../core/index.ts'
import { findRepeats, standAside } from './adopt.ts'
import { InstanceBatcher } from './batcher.ts'
import {
  CITY_BUDGETS, CITY_LOD_KINDS, FACTION_REACH, KIND_RULES, LOD_TUNING,
  type CityBudget, type CityLodKind, type CityProfile, type KindRule, type LodLevel, type QualityStep,
} from './config.ts'
import { CityFrustum } from './frustum.ts'
import { makeCityLevels, releaseLight, trianglesOf, type CityPart, type CityShapes } from './levels.ts'
import { BudgetFit, FULL_FIT, fitShare, hashText, ownShare, pickCityLod, settleFit, type LodPick } from './lod.ts'
import { FrameScaler } from './scaler.ts'
import { TextureMemoryTracker, type TextureUse } from './textures.ts'

interface SpecBase {
  /** Its own name in this manager. */
  id: string
  kind: CityLodKind
  /** Distances (m) of its own instead of the kind's. */
  reach?: readonly [number, number, number]
}

/** Many copies of one thing: houses of a kind, lamps, trees, soldiers. */
export interface InstancedGroupSpec extends SpecBase {
  /** Drawn at levels 0, 1 and 2, or only the full one: the lighter two are then made from it. */
  shapes: CityShapes | readonly CityPart[]
  /** Where each copy stands, in the space of the manager's `root`. */
  placements: readonly Matrix4[] | Float32Array
  /** Three numbers a copy. */
  colors?: Float32Array | null
  castShadow?: boolean
  receiveShadow?: boolean
}

/** One thing there is only one of: a citadel, a district. It is shown and hidden whole. */
export interface ObjectGroupSpec extends SpecBase {
  levels: readonly [Object3D, Object3D | null, Object3D | null]
}

/** A kit that sorts its own detail: it is only measured, and what it draws comes off the budget of the rest. */
export interface SelfManagedGroupSpec extends SpecBase {
  selfManaged: Object3D
  /** Told when the quality changes, to pull its own distances in. */
  onQuality?: (q: Readonly<QualityStep>) => void
}

export type CityLodGroupSpec = InstancedGroupSpec | ObjectGroupSpec | SelfManagedGroupSpec

export interface CityLodHandle {
  readonly id: string
  /** How many copies it has. */
  readonly count: number
  /** Move one copy: a soldier on patrol. */
  setPlacement(copy: number, matrix: Matrix4): void
  /** Leave the whole group out, or bring it back. */
  setVisible(on: boolean): void
  /** What copy `copy` was drawn at last: 0, 1, 2, or -1 when it was not. */
  levelOf(copy?: number): LodLevel | -1
  /** An object group was moved or rebuilt: measure it again. */
  refresh(): void
  /** Take it out of the city; kit objects are left as they were found. */
  release(): void
}

export interface CityPerfOptions {
  faction: FactionId
  /** The same seed always thins the same trees and staggers the same copies. */
  seed: number
  camera?: Camera
  /** 'mobile' if left out. */
  profile?: CityProfile
  budget?: Partial<CityBudget>
  /** False when somebody else watches the frame rate (the game's own governor): then call `setQuality`. True if left out. */
  adaptive?: boolean
  /** Whether a shadow map is drawn: its draw calls count too. True if left out. */
  shadows?: boolean
  /** The way to the sun, so what stands out of view still throws its shadow into it. */
  towardSun?: Vector3 | null
  onQuality?: (q: Readonly<QualityStep>, step: number) => void
}

export interface KindStats {
  total: number
  drawn: number
  levels: [number, number, number]
}

export interface CityPerfStats {
  fps: number
  frameMs: number
  /** Time the last update took (ms). */
  updateMs: number
  /** 0 is best. */
  qualityStep: number
  quality: Readonly<QualityStep>
  /** The device holds a slower pace whatever is drawn. */
  capped: boolean
  /** Share of the LOD distances the budget allows now. */
  budgetFit: number
  /** This frame, shadow pass included. */
  drawCalls: number
  triangles: number
  budget: Readonly<CityBudget>
  overBudget: boolean
  groups: number
  copies: number
  drawn: number
  culled: number
  kinds: Record<CityLodKind, KindStats>
  /** Bytes of matrices and colours sent to the card by the last update. */
  uploadedBytes: number
  textures: { bytes: number; count: number; overBudget: boolean; largest: TextureUse[]; /** Largest edge at which all would fit. */ edge: number | null }
}

interface Entry {
  id: string
  kind: CityLodKind
  rule: KindRule
  on: boolean
  count: number
  levels: Int8Array
  sight: Uint8Array
  distance: Float32Array
  jitter: Float32Array
  rank: Float32Array
  triangles: [number, number, number]
  /** The same for a copy that is left out when far. */
  thinned: [number, number, number]
  calls: [number, number, number]
  batch: InstanceBatcher | null
  objects: readonly (Object3D | null)[]
  sphere: Sphere
  onQuality: SelfManagedGroupSpec['onQuality']
  /** Load of a kit that sorts its own detail; null for the rest. */
  load: { root: Object3D; triangles: number; calls: number } | null
  /** Not measured yet. */
  fresh: boolean
  undo: (() => void)[]
}

const AWAY = 3 as const

export class CityPerfManager {
  /** Holds the instanced groups; add it to the scene, unmoved. */
  readonly root = new Group()
  readonly faction: FactionId
  readonly seed: number
  readonly budget: Readonly<CityBudget>
  readonly textures = new TextureMemoryTracker()
  readonly frustum = new CityFrustum()
  private readonly options: CityPerfOptions
  private readonly entries = new Map<string, Entry>()
  private readonly scaler = new FrameScaler()
  private readonly triangleFit = new BudgetFit()
  private readonly callFit = new BudgetFit()
  private readonly out = { calls: 0, shadowCalls: 0, uploaded: 0 }
  private camera: Camera | null
  private fit = FULL_FIT
  private ticks = 0
  private triangles = 0
  private calls = 0
  private updateMs = 0
  private disposed = false

  constructor(options: CityPerfOptions) {
    this.options = options
    this.faction = options.faction
    this.seed = Math.floor(options.seed)
    this.budget = { ...CITY_BUDGETS[options.profile ?? 'mobile'], ...options.budget }
    this.camera = options.camera ?? null
    this.root.name = `city-perf-${this.faction}`
    this.setSun(options.towardSun ?? null)
  }

  get quality(): Readonly<QualityStep> {
    return this.scaler.quality
  }

  setCamera(camera: Camera): void {
    this.camera = camera
  }

  setSun(towardSun: Vector3 | null, longestShadow?: number): void {
    this.frustum.setSun(this.options.shadows === false ? null : towardSun, longestShadow)
  }

  /** Set the quality by hand (0 best), as when the game's own governor decides. */
  setQuality(step: number): void {
    const before = this.scaler.step
    this.scaler.reset(step)
    if (this.scaler.step !== before) this.tellQuality()
  }

  /** Judge the frame rate anew: after a loading screen or a big change to the city. */
  settle(): void {
    this.scaler.reset(this.scaler.step)
  }

  registerCityLodGroup(spec: CityLodGroupSpec): CityLodHandle {
    if (this.disposed) throw new Error('CityPerfManager: already disposed')
    if (this.entries.has(spec.id)) throw new Error(`CityPerfManager: there is a group "${spec.id}" already`)
    const rule = spec.reach ? { ...KIND_RULES[spec.kind], reach: spec.reach } : KIND_RULES[spec.kind]
    const entry: Entry = {
      id: spec.id, kind: spec.kind, rule, on: true, count: 1,
      levels: new Int8Array(0), sight: new Uint8Array(0), distance: new Float32Array(0), jitter: new Float32Array(0), rank: new Float32Array(0),
      triangles: [0, 0, 0], thinned: [0, 0, 0], calls: [0, 0, 0], batch: null, objects: [], sphere: new Sphere(), onQuality: undefined, load: null, fresh: true, undo: [],
    }
    if ('shapes' in spec) this.addInstances(entry, spec)
    else if ('levels' in spec) this.addObjects(entry, spec)
    else {
      entry.count = 0
      entry.load = { root: spec.selfManaged, triangles: 0, calls: 0 }
      entry.onQuality = spec.onQuality
      entry.undo.push(this.textures.track(spec.selfManaged))
      if (this.scaler.step > 0) spec.onQuality?.(this.quality)
    }
    entry.levels = new Int8Array(entry.count).fill(AWAY)
    entry.sight = new Uint8Array(entry.count)
    entry.distance = new Float32Array(entry.count)
    const own = hashText(spec.id, this.seed)
    entry.jitter = Float32Array.from({ length: entry.count }, (_, i) => 1 + (ownShare(own, i) * 2 - 1) * LOD_TUNING.jitter)
    entry.rank = Float32Array.from({ length: entry.count }, (_, i) => ownShare(own ^ 0x5bd1e995, i))
    if (entry.batch) entry.thinned[0] = entry.triangles[0]
    this.entries.set(spec.id, entry)
    return this.handleOf(entry)
  }

  /**
   * Take over a finished kit that repeats its meshes (same geometry, same material): copies become instances with three
   * levels, the originals step aside until release. Anything it cannot instance safely is left alone and measured.
   */
  adoptCityObject(id: string, kind: CityLodKind, object: Object3D, least = 3): CityLodHandle[] {
    const found = findRepeats(object, this.root, least)
    const handles = found.map((b, i) => {
      const handle = this.registerCityLodGroup({
        id: `${id}/${i}`, kind, shapes: [{ geometry: b.geometry, material: b.material, depth: b.depth }], placements: b.matrices, colors: b.colors, castShadow: b.cast, receiveShadow: b.receive,
      })
      this.entries.get(handle.id)?.undo.push(standAside(b.sources))
      return handle
    })
    handles.push(this.registerCityLodGroup({ id: `${id}/rest`, kind, selfManaged: object }))
    return handles
  }

  private addInstances(entry: Entry, spec: InstancedGroupSpec): void {
    let shapes: CityShapes
    const matrices = spec.placements instanceof Float32Array ? spec.placements : new Float32Array(spec.placements.length * 16)
    if (!(spec.placements instanceof Float32Array)) spec.placements.forEach((m, i) => m.toArray(matrices, i * 16))
    if (isLevels(spec.shapes)) shapes = spec.shapes
    else {
      let scale = 0
      const m = new Matrix4()
      for (let i = 0; i < matrices.length; i += 16) scale = Math.max(scale, m.fromArray(matrices, i).getMaxScaleOnAxis())
      const own = makeCityLevels(spec.shapes, spec.kind, scale || 1)
      shapes = own.shapes
      entry.undo.push(() => own.made.forEach(releaseLight))
    }
    const casts = spec.castShadow === false ? ([false, false, false] as const) : entry.rule.cast
    const batch = new InstanceBatcher({
      shapes, matrices, colors: spec.colors, cast: casts, receive: spec.receiveShadow ?? true, name: spec.id,
    })
    entry.batch = batch
    entry.count = batch.count
    const twice = (l: number): number => (batch.casts[l] && this.options.shadows !== false ? 2 : 1)
    entry.triangles = [0, 1, 2].map((l) => batch.triangles[l] * twice(l)) as [number, number, number]
    this.root.add(batch.group)
    const seen = new Set<Material>()
    for (const parts of shapes) for (const p of parts ?? []) for (const m of Array.isArray(p.material) ? p.material : [p.material]) seen.add(m)
    for (const m of seen) entry.undo.push(this.textures.track(m))
    entry.undo.push(() => batch.dispose())
  }

  private addObjects(entry: Entry, spec: ObjectGroupSpec): void {
    entry.objects = spec.levels
    const own = new Set(spec.levels.filter((o): o is Object3D => o !== null))
    for (const o of own) {
      const was = o.visible
      if (!o.parent) {
        this.root.add(o)
        entry.undo.push(() => o.removeFromParent())
      }
      entry.undo.push(() => { o.visible = was }, this.textures.track(o))
    }
    this.measure(entry)
  }

  private measure(entry: Entry): void {
    const first = entry.objects[0]
    if (!first) return
    first.updateWorldMatrix(true, true)
    new Box3().setFromObject(first).getBoundingSphere(entry.sphere)
    entry.objects.forEach((o, l) => {
      const load = o ? loadOf(o, null, this.options.shadows !== false) : { calls: 0, triangles: 0 }
      entry.triangles[l] = load.triangles
      entry.calls[l] = load.calls
    })
    entry.thinned[0] = entry.triangles[0]
  }

  private handleOf(entry: Entry): CityLodHandle {
    return {
      id: entry.id,
      count: entry.count,
      setPlacement: (copy, matrix) => {
        if (!entry.batch) throw new Error(`${entry.id}: only instanced groups have placements`)
        entry.batch.setMatrixAt(copy, matrix)
      },
      setVisible: (on) => {
        if (entry.on === on) return
        entry.on = on
        if (entry.load) entry.load.root.visible = on
      },
      levelOf: (copy = 0) => (entry.on && entry.sight[copy] && entry.levels[copy] < AWAY ? (entry.levels[copy] as LodLevel) : -1),
      refresh: () => this.measure(entry),
      release: () => this.release(entry),
    }
  }

  private release(entry: Entry): void {
    if (this.entries.get(entry.id) !== entry) return
    this.entries.delete(entry.id)
    if (entry.load && !entry.on) entry.load.root.visible = true
    for (const undo of entry.undo) undo()
    entry.undo.length = 0
    entry.batch = null
    entry.objects = []
  }

  /** Call once a frame, after the camera has moved and before the scene is drawn. `dt`: seconds since the last frame. */
  update(dt: number, camera?: Camera): void {
    if (camera) this.camera = camera
    if (this.disposed || !this.camera) return
    const from = performance.now()
    if (this.options.adaptive !== false && this.scaler.frame(dt)) this.tellQuality()
    this.frustum.update(this.camera)
    const full = this.quality.distance * FACTION_REACH[this.faction] * this.frustum.zoom
    this.look(full)
    this.draw(full * fitShare(this.fit))
    this.ticks++
    this.updateMs = performance.now() - from
  }

  /** First pass: what is in view, and how far detail may reach. */
  private look(full: number): void {
    const { triangleFit, callFit, frustum } = this
    const { eye } = frustum
    const { density } = this.quality
    const shadows = this.options.shadows !== false
    triangleFit.clear()
    callFit.clear()
    let nth = 0
    for (const e of this.entries.values()) {
      nth++
      if (e.load) {
        if (e.fresh || (this.ticks + nth) % LOD_TUNING.meterEvery === 0) loadOf(e.load.root, frustum, shadows, e.load)
        e.fresh = false
        if (e.on) {
          triangleFit.addFixed(e.load.triangles)
          callFit.addFixed(e.load.calls)
        }
        continue
      }
      if (!e.on) continue
      e.batch?.follow()
      const { reach, cast, thin } = e.rule
      const casts = shadows && (e.batch ? e.batch.casts : cast).some(Boolean)
      const bounds = e.batch?.bounds
      const s = e.batch ? e.batch.bound : e.sphere
      const whole = e.count === 0 ? 0 : frustum.sees(s.center.x, s.center.y, s.center.z, s.radius, casts)
      if (whole === 0) {
        e.sight.fill(0)
        continue
      }
      for (let i = 0; i < e.count; i++) {
        const x = bounds ? bounds[i * 4] : s.center.x
        const y = bounds ? bounds[i * 4 + 1] : s.center.y
        const z = bounds ? bounds[i * 4 + 2] : s.center.z
        const r = bounds ? bounds[i * 4 + 3] : s.radius
        e.sight[i] = whole === 2 || frustum.sees(x, y, z, r, casts) ? 1 : 0
        if (!e.sight[i]) continue
        // From the eye to its near side: a citadel is as detailed as the part of it that is close.
        const distance = Math.max(0, Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r)
        e.distance[i] = distance
        const scale = full * e.jitter[i]
        const thinned = thin && e.rank[i] >= density
        triangleFit.add(distance, reach, scale, thinned ? e.thinned : e.triangles)
        if (!e.batch) callFit.add(distance, reach, scale, e.calls)
      }
      if (e.batch) callFit.addFixed(e.batch.mostCalls(shadows))
    }
    this.fit = settleFit(this.fit, Math.min(triangleFit.best(this.budget.triangles), callFit.best(this.budget.drawCalls)))
  }

  /** Second pass: put everything at its level. */
  private draw(scale: number): void {
    const { density } = this.quality
    const { out } = this
    out.calls = out.shadowCalls = out.uploaded = 0
    let triangles = 0
    let calls = 0
    for (const e of this.entries.values()) {
      if (e.load) {
        if (e.on) {
          triangles += e.load.triangles
          calls += e.load.calls
        }
        continue
      }
      e.batch?.begin()
      let shown = -1
      for (let i = 0; i < e.count; i++) {
        if (!e.on || !e.sight[i]) continue
        let level = pickCityLod(e.distance[i], e.rule.reach, scale * e.jitter[i], e.levels[i] as LodPick)
        e.levels[i] = level
        if (level > 0 && e.rule.thin && e.rank[i] >= density) e.levels[i] = level = AWAY
        if (level === AWAY) continue
        e.batch?.put(i, level)
        shown = level
        triangles += e.triangles[level]
        if (!e.batch) calls += e.calls[level]
      }
      if (e.batch) e.batch.end(out)
      else {
        const now = shown < 0 ? null : e.objects[shown]
        for (const o of e.objects) if (o) o.visible = o === now
      }
    }
    this.triangles = triangles
    this.calls = calls + out.calls + (this.options.shadows === false ? 0 : out.shadowCalls)
  }

  private tellQuality(): void {
    const q = this.quality
    for (const e of this.entries.values()) e.onQuality?.(q)
    this.options.onQuality?.(q, this.scaler.step)
  }

  /** A fresh reading; the texture list is worked out here, so ask a few times a second at most. */
  getCityPerfStats(): CityPerfStats {
    const kinds = Object.fromEntries(CITY_LOD_KINDS.map((k): [CityLodKind, KindStats] => [k, { total: 0, drawn: 0, levels: [0, 0, 0] }])) as Record<CityLodKind, KindStats>
    let copies = 0
    let drawn = 0
    for (const e of this.entries.values()) {
      if (e.load) continue
      const k = kinds[e.kind]
      k.total += e.count
      copies += e.count
      for (let i = 0; i < e.count; i++) {
        const l = e.levels[i]
        // A level with nothing in it is a thing not drawn.
        if (!e.on || !e.sight[i] || l === AWAY || e.triangles[l] === 0) continue
        k.levels[l]++
        k.drawn++
        drawn++
      }
    }
    const { bytes, count } = this.textures.total()
    const frame = this.scaler.average
    return {
      fps: 1 / frame, frameMs: frame * 1000, updateMs: this.updateMs, qualityStep: this.scaler.step, quality: this.quality, capped: this.scaler.capped,
      budgetFit: fitShare(this.fit), drawCalls: this.calls, triangles: this.triangles, budget: this.budget,
      overBudget: this.calls > this.budget.drawCalls || this.triangles > this.budget.triangles,
      groups: this.entries.size, copies, drawn, culled: copies - drawn, kinds, uploadedBytes: this.out.uploaded,
      textures: {
        bytes, count, overBudget: bytes > this.budget.textureBytes, largest: this.textures.list().slice(0, 5), edge: this.textures.edgeFor(this.budget.textureBytes),
      },
    }
  }

  /** Puts every kit back as it was found and frees what was made here. Kits' own geometries, materials and textures stay. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    // Last in, first out: an adopted kit stands aside before what is left of it is measured.
    for (const e of [...this.entries.values()].reverse()) this.release(e)
    this.textures.clear()
    this.root.removeFromParent()
    this.root.clear()
    this.camera = null
  }
}

const isLevels = (s: CityShapes | readonly CityPart[]): s is CityShapes => Array.isArray(s[0])

/** Draw calls and triangles of what is shown under `root`, shadow pass included; with a view, only what is in it. */
function loadOf(root: Object3D, view: CityFrustum | null, shadows: boolean, into = { calls: 0, triangles: 0 }): { calls: number; triangles: number } {
  into.calls = into.triangles = 0
  const walk = (o: Object3D): void => {
    if (!o.visible && o !== root) return
    const mesh = o as Mesh
    if (mesh.isMesh && mesh.layers.mask !== 0) {
      const copies = mesh instanceof InstancedMesh ? mesh.count : 1
      if (copies > 0 && !(view && mesh.frustumCulled && !view.seesMesh(mesh))) {
        const passes = shadows && mesh.castShadow ? 2 : 1
        into.calls += (Array.isArray(mesh.material) ? Math.max(1, mesh.geometry.groups.length) : 1) * passes
        into.triangles += trianglesOf(mesh.geometry) * copies * passes
      }
    }
    for (const c of o.children) walk(c)
  }
  walk(root)
  return into
}
