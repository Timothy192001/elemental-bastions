// One building: a THREE.Group ready to be placed, with what the game needs to know about it.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { rectPolygon, type Point } from '../../layout/geometry.ts'
import { MeshKit, type Slot, type V3 } from './mesh-kit.ts'
import { BUILDERS } from './prefabs.ts'
import { DETAILS, PREFABS, PREFAB_IDS, resolveSpec, specKey, type BuildingOptions, type BuildingSpec, type PrefabId } from './spec.ts'
import type { SolidBox, Works } from './storeys.ts'
import { GLOW, farMaterial, glowMaterial, surfaceMaterial } from './surfaces.ts'
import type { BuildingTheme } from './themes.ts'

export interface DoorAnchor {
  /** Where to stand to use the door: on the ground at the foot of its steps. */
  position: THREE.Vector3
  /** On the sill, in the doorway. */
  threshold: THREE.Vector3
  /** The way somebody at `position` looks to face the door (0 = +Z, as everywhere in the game). */
  yaw: number
  width: number
  height: number
}

/** Everything is in metres in the group's own frame (origin on the ground, front along +Z), `scale` included. */
export interface BuildingMeta {
  prefab: PrefabId
  name: string
  faction: FactionId
  seed: number
  floors: number
  variant: number
  scale: number
  /** All of it: eaves, steps, chimneys, and the foundations that go down past y = 0. */
  bounds: THREE.Box3
  door: DoorAnchor
  /** What cannot be walked through. */
  solids: SolidBox[]
  /** Chimney tops and the like, for a smoke effect. */
  smoke: THREE.Vector3[]
  triangles: number
  drawCalls: number
}

type Part = Slot | 'far'

/** A shape drawn once and used by every copy of it. */
export interface Shape {
  parts: ReadonlyMap<Part, THREE.BufferGeometry>
  bounds: THREE.Box3
  door: NonNullable<Works['door']>
  solids: SolidBox[]
  smoke: V3[]
  triangles: number
}

const shapes = new Map<string, { shape: Shape; users: number }>()

function draw(spec: BuildingSpec): Shape {
  const k = new MeshKit(DETAILS.indexOf(spec.detail))
  const works: Works = {
    k, t: spec.theme, r: makeRng(spec.seed ^ (PREFAB_IDS.indexOf(spec.prefab) * 7919)),
    spec, flip: spec.variant === 1 ? -1 : 1, solids: [], smoke: [], door: null,
  }
  BUILDERS[spec.prefab](works)
  if (!works.door) throw new Error(`${spec.prefab} has no door`)
  const parts = k.geometries()
  const bounds = new THREE.Box3()
  for (const g of parts.values()) if (g.boundingBox) bounds.union(g.boundingBox)
  return { parts, bounds, door: works.door, solids: works.solids, smoke: works.smoke, triangles: k.triangles }
}

/** The spec's shape, drawn now or already there. Give it back with `releaseShape`. */
export function takeShape(spec: BuildingSpec): Shape {
  const key = specKey(spec)
  let e = shapes.get(key)
  if (!e) shapes.set(key, (e = { shape: draw(spec), users: 0 }))
  e.users++
  return e.shape
}

export function releaseShape(spec: BuildingSpec): void {
  const key = specKey(spec)
  const e = shapes.get(key)
  if (!e || --e.users > 0) return
  for (const g of e.shape.parts.values()) g.dispose()
  shapes.delete(key)
}

/** How many different shapes are in memory. */
export const shapesInUse = (): number => shapes.size

export function partMaterial(part: Part, theme: BuildingTheme, glow: THREE.Material): THREE.Material {
  if (part === 'glow') return glow
  if (part === 'far') return farMaterial()
  return surfaceMaterial(part === 'stone' ? theme.masonry : part === 'roof' ? theme.roofTile : part)
}

export function setGlow(m: THREE.MeshStandardMaterial, night: number): void {
  m.emissiveIntensity = GLOW.day + (GLOW.night - GLOW.day) * Math.min(1, Math.max(0, night))
}

export function metaOf(spec: BuildingSpec, shape: Shape): BuildingMeta {
  const k = spec.scale
  const at = (p: V3): THREE.Vector3 => new THREE.Vector3(p[0] * k, p[1] * k, p[2] * k)
  return {
    prefab: spec.prefab,
    name: PREFABS[spec.prefab].name,
    faction: spec.faction,
    seed: spec.seed,
    floors: spec.floors,
    variant: spec.variant,
    scale: k,
    bounds: new THREE.Box3(shape.bounds.min.clone().multiplyScalar(k), shape.bounds.max.clone().multiplyScalar(k)),
    door: { position: at(shape.door.foot), threshold: at(shape.door.threshold), yaw: Math.PI, width: shape.door.width * k, height: shape.door.height * k },
    solids: shape.solids.map((s) => ({ minX: s.minX * k, maxX: s.maxX * k, minZ: s.minZ * k, maxZ: s.maxZ * k, height: s.height * k })),
    smoke: shape.smoke.map(at),
    triangles: shape.triangles,
    drawCalls: shape.parts.size,
  }
}

/** A building's solids where it stands, as corner points: the form `src/bases/layout` and the walker use. */
export function solidsAt(meta: BuildingMeta, x: number, z: number, yaw = 0): { area: Point[]; height: number }[] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return meta.solids.map((b) => ({
    area: rectPolygon(b).map((p) => ({ x: x + p.x * c + p.z * s, z: z - p.x * s + p.z * c })),
    height: b.height,
  }))
}

export class ModularBuilding extends THREE.Group {
  readonly meta: BuildingMeta
  /** Stands at `meta.door.position` looking at the door; its world position is where a visitor goes. */
  readonly doorAnchor: THREE.Object3D
  private readonly spec: BuildingSpec
  private readonly glow: THREE.MeshStandardMaterial
  private night = 0
  private gone = false

  constructor(spec: BuildingSpec) {
    super()
    this.spec = spec
    const shape = takeShape(spec)
    this.meta = metaOf(spec, shape)
    this.name = `building:${spec.prefab}`
    this.userData.building = this.meta
    this.glow = glowMaterial()
    // The size sits on a node of its own, so whoever places the building may scale the group as well.
    const body = new THREE.Group()
    body.name = 'body'
    body.scale.setScalar(spec.scale)
    for (const [part, g] of shape.parts) {
      const mesh = new THREE.Mesh(g, partMaterial(part, spec.theme, this.glow))
      mesh.name = part
      mesh.castShadow = part !== 'glow'
      mesh.receiveShadow = true
      body.add(mesh)
    }
    this.doorAnchor = new THREE.Object3D()
    this.doorAnchor.name = 'door'
    this.doorAnchor.position.copy(this.meta.door.position)
    this.doorAnchor.rotation.y = this.meta.door.yaw
    this.add(body, this.doorAnchor)
  }

  /** 0 is day, 1 night: windows and lanterns light up. A boolean will do too. */
  setNight(level: number | boolean): void {
    this.night = Number(level)
    setGlow(this.glow, this.night)
  }

  /** Another of the same, sharing this one's geometry. (`Object3D.clone` cannot count who uses it.) */
  override clone(): this {
    const copy = new ModularBuilding(this.spec)
    copy.position.copy(this.position)
    copy.quaternion.copy(this.quaternion)
    copy.scale.copy(this.scale)
    copy.setNight(this.night)
    return copy as this
  }

  /** Takes it out of the scene and lets go of what only it used. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.removeFromParent()
    this.glow.dispose()
    releaseShape(this.spec)
  }
}

export function createBuilding(prefab: PrefabId, options: BuildingOptions): ModularBuilding {
  return new ModularBuilding(resolveSpec(prefab, options))
}
