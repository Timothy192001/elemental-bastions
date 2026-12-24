// Collects a landmark's parts and hands them back as few meshes: one per material for the bulk, one per material for
// the fine detail that is left out from afar, and instanced meshes for whatever repeats.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import type { Geo } from './geo.ts'
import { makePuffs, type PuffSpec } from './puffs.ts'
import type { LandmarkLevel } from './specs.ts'
import type { SurfaceId, Surfaces } from './surfaces.ts'

export type Quality = 'low' | 'high'

export interface Place {
  x?: number
  y?: number
  z?: number
  /** Turned by these, in the order x, z, then y. */
  rx?: number
  ry?: number
  rz?: number
  s?: number | readonly [number, number, number]
}

const e = new THREE.Euler()
const q = new THREE.Quaternion()

export function at(p: Place): THREE.Matrix4 {
  const s = p.s ?? 1
  e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YZX')
  q.setFromEuler(e)
  return new THREE.Matrix4().compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0), q,
    typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(s[0], s[1], s[2]),
  )
}

export interface PartOptions {
  /** Left out when the camera is far away. */
  fine?: boolean
  /** Casts no shadow. */
  noShadow?: boolean
}

export type Mover = (time: number, dt: number) => void

/** Materials that are light, water or air: no shadows, and drawn after the solid ones. */
const SOFT: readonly SurfaceId[] = ['fall', 'stream', 'wind', 'glow', 'lava', 'lavafall', 'pool']

export class Builder {
  readonly rnd: Rng
  readonly group = new THREE.Group()
  readonly fine = new THREE.Group()
  readonly solids: BaseCollider[] = []
  readonly lights: { x: number; y: number; z: number; color: number; radius: number }[] = []
  readonly movers: Mover[] = []
  private parts = new Map<string, Geo[]>()
  private own: THREE.Material[] = []
  readonly surfaces: Surfaces
  readonly level: LandmarkLevel
  readonly quality: Quality
  readonly shadows: boolean

  constructor(surfaces: Surfaces, seed: number, level: LandmarkLevel, quality: Quality, shadows: boolean) {
    this.surfaces = surfaces
    this.level = level
    this.quality = quality
    this.shadows = shadows
    this.rnd = makeRng(Math.imul(seed, 7919) + this.salt(surfaces.faction))
    this.fine.name = 'fine'
    this.group.add(this.fine)
  }

  private salt(f: FactionId): number {
    return FACTION_IDS.indexOf(f) * 104729 + 31
  }

  get high(): boolean {
    return this.quality === 'high'
  }

  /** `n` on a computer, `low` (or half) on a phone. */
  pick(n: number, low = Math.round(n / 2)): number {
    return this.high ? n : low
  }

  span(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rnd()
  }

  add(id: SurfaceId, g: Geo, p?: Place | THREE.Matrix4, o: PartOptions = {}): void {
    if (p) g.applyMatrix4(p instanceof THREE.Matrix4 ? p : at(p))
    const key = `${id}|${o.fine ? 1 : 0}|${o.noShadow ? 1 : 0}`
    const list = this.parts.get(key)
    if (list) list.push(g)
    else this.parts.set(key, [g])
  }

  private shadow(m: THREE.Mesh, id: SurfaceId, o: PartOptions): void {
    const soft = SOFT.includes(id)
    m.castShadow = this.shadows && !soft && !o.noShadow
    m.receiveShadow = this.shadows && !soft
    if (id === 'fall' || id === 'stream') m.renderOrder = 2
    if (id === 'wind') m.renderOrder = 5
  }

  /** The same shape many times over. */
  many(id: SurfaceId, g: Geo, places: readonly (Place | THREE.Matrix4)[], o: PartOptions & { tone?: number; parent?: THREE.Object3D } = {}): THREE.InstancedMesh | null {
    if (!places.length) { g.dispose(); return null }
    const m = new THREE.InstancedMesh(g, this.surfaces.get(id), places.length)
    const c = new THREE.Color()
    places.forEach((p, i) => {
      m.setMatrixAt(i, p instanceof THREE.Matrix4 ? p : at(p))
      if (o.tone) m.setColorAt(i, c.setScalar(1 + (this.rnd() - 0.5) * o.tone))
    })
    m.name = `${id}-many`
    m.computeBoundingSphere()
    this.shadow(m, id, o)
    ;(o.parent ?? (o.fine ? this.fine : this.group)).add(m)
    return m
  }

  /** A part of its own that moves; merged from the shapes given. */
  moving(list: readonly (readonly [SurfaceId, Geo])[], p: Place, o: PartOptions = {}): THREE.Group {
    const holder = new THREE.Group()
    holder.applyMatrix4(at(p))
    const by = new Map<SurfaceId, Geo[]>()
    for (const [id, g] of list) by.set(id, [...(by.get(id) ?? []), g])
    for (const [id, gs] of by) {
      const m = new THREE.Mesh(merge(gs), this.surfaces.get(id))
      this.shadow(m, id, o)
      holder.add(m)
    }
    ;(o.fine ? this.fine : this.group).add(holder)
    return holder
  }

  puffs(p: PuffSpec, o: PartOptions = {}): void {
    const m = makePuffs(this.surfaces, { ...p, count: this.pick(p.count) }, this.rnd)
    this.own.push(m.material as THREE.Material)
    ;(o.fine ? this.fine : this.group).add(m)
  }

  round(x: number, z: number, r: number, height: number, sides = 12): void {
    this.solids.push({
      kind: 'poly', height,
      points: Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2
        return [x + Math.sin(a) * r, z + Math.cos(a) * r] as const
      }),
    })
  }

  light(x: number, y: number, z: number, color: number, radius: number): void {
    this.lights.push({ x, y, z, color, radius })
  }

  /** Everything added becomes meshes. */
  done(): THREE.Material[] {
    for (const [key, list] of this.parts) {
      const [id, fine, noShadow] = key.split('|')
      const m = new THREE.Mesh(merge(list), this.surfaces.get(id as SurfaceId))
      m.name = fine === '1' ? `${id}-fine` : id
      this.shadow(m, id as SurfaceId, { noShadow: noShadow === '1' })
      ;(fine === '1' ? this.fine : this.group).add(m)
    }
    this.parts.clear()
    return this.own
  }
}

function merge(list: Geo[]): Geo {
  const g = mergeGeometries(list, false)
  if (!g) throw new Error('landmark parts do not fit together')
  for (const p of list) p.dispose()
  g.computeBoundingSphere()
  return g
}
