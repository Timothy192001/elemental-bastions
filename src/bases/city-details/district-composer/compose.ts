// Builds a city from its blueprint. Whatever the registries offer is used; everything else is drawn by `pieces.ts`.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { estimateCityBudget, measureCityBudget, type CityBudget, type PieceCosts } from './budget.ts'
import { FINENESS, drawPlot, drawProp, drawRoads } from './pieces.ts'
import { collectColliders, planCity, seedOf, validateBlueprint, type Aabb, type CityPlan, type PlannedDistrict, type PlannedPlot, type PlannedRoad } from './plan.ts'
import { SURFACE_SIZE, releaseSurface, takeSurface, type SurfaceId } from './surfaces.ts'
import type { CityBlueprint, DensityTier, DistrictKind, PlotKind, PropKind, ThemeConfig } from './types.ts'
import { CityWriter, type MatId, type V3 } from './writer.ts'

/** What every builder is told. */
export interface PieceContext {
  faction: FactionId
  /** The piece's own whole number: the same one always asks for the same piece. */
  seed: number
  theme: ThemeConfig
  density: DensityTier
}

/** A finished piece with anything it needs to be run or cleared away. */
export interface PieceParts {
  object?: THREE.Object3D
  /** Other names modules give their root. */
  group?: THREE.Object3D
  root?: THREE.Object3D
  update?: (dt: number) => void
  dispose?: () => void
  /** World boxes instead of the plan's own for this piece. */
  colliders?: readonly Aabb[]
}

/** A builder may give a bare object, a piece with parts, or nothing (a stub): then the composer draws it itself. */
export type BuiltPiece = THREE.Object3D | PieceParts | null | undefined

/** A plot or district is made round its own middle, foot at y = 0, front to +z; the composer puts it in place. */
export type PlotBuilder = (c: PieceContext & { plot: PlannedPlot; width: number; depth: number; height: number }) => BuiltPiece
export type DistrictBuilder = (c: PieceContext & { district: PlannedDistrict; width: number; depth: number }) => BuiltPiece
/** One prop, made once: the composer draws all its copies as instances of the meshes in it. */
export type PropBuilder = (c: PieceContext & { kind: PropKind }) => BuiltPiece
/** All streets at once, in world places. */
export type RoadBuilder = (c: PieceContext & { roads: readonly PlannedRoad[]; y: number }) => BuiltPiece
export type GroundBuilder = (c: PieceContext & { plan: CityPlan }) => BuiltPiece

export interface CityRegistries {
  /** Takes over a whole district, its plots and its props. */
  districts?: Partial<Record<DistrictKind, DistrictBuilder>>
  plots?: Partial<Record<PlotKind, PlotBuilder>>
  props?: Partial<Record<PropKind, PropBuilder>>
  roads?: RoadBuilder
  /** `false`: draw no ground, the map has its own. */
  ground?: GroundBuilder | false
  /** What the pieces above cost, for `estimate`. */
  costs?: PieceCosts
}

export interface CityScene {
  /** Holds everything, already in world places: add it to the scene as it is. */
  group: THREE.Group
  plan: CityPlan
  colliders: Aabb[]
  estimate: CityBudget & { fits: boolean }
  budget: CityBudget
  update(dt: number): void
  dispose(): void
}

const isObject = (p: THREE.Object3D | PieceParts): p is THREE.Object3D => (p as THREE.Object3D).isObject3D === true

function open(piece: BuiltPiece): (PieceParts & { object: THREE.Object3D }) | null {
  if (!piece) return null
  if (isObject(piece)) return { object: piece }
  const object = piece.object ?? piece.group ?? piece.root
  if (!object) return null
  return {
    object,
    // Called on the piece itself, in case it is a class.
    update: piece.update && ((dt) => piece.update?.(dt)),
    dispose: piece.dispose && (() => piece.dispose?.()),
    colliders: piece.colliders,
  }
}

function surfacesOf(t: ThemeConfig): Record<MatId, SurfaceId | null> {
  return {
    wall: t.wallPattern,
    trim: 'panel',
    roof: 'tiles',
    wood: 'planks',
    metal: 'metal',
    paving: 'flags',
    road: 'cobbles',
    cloth: 'cloth',
    glow: null,
    ground: 'soil',
  }
}

/** The city's materials, made as they are asked for. */
class Wardrobe {
  private readonly made = new Map<MatId, THREE.Material>()
  private readonly taken: SurfaceId[] = []
  private readonly surfaces: Record<MatId, SurfaceId | null>
  private readonly size: number

  constructor(surfaces: Record<MatId, SurfaceId | null>, size: number) {
    this.surfaces = surfaces
    this.size = size
  }

  get(id: MatId): THREE.Material {
    let m = this.made.get(id)
    if (!m) this.made.set(id, (m = this.make(id)))
    return m
  }

  private make(id: MatId): THREE.Material {
    const surface = this.surfaces[id]
    if (!surface) return new THREE.MeshBasicMaterial({ name: `city-${id}`, vertexColors: true })
    this.taken.push(surface)
    const m = new THREE.MeshStandardMaterial({
      name: `city-${id}`,
      vertexColors: true,
      ...takeSurface(surface, this.size),
      metalness: id === 'metal' ? 0.55 : 0,
      side: id === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
    })
    if (id === 'ground') {
      // Streets and courts lie just above it.
      m.polygonOffset = true
      m.polygonOffsetFactor = 1
      m.polygonOffsetUnits = 2
    }
    return m
  }

  dispose(): void {
    for (const m of this.made.values()) m.dispose()
    for (const s of this.taken) releaseSurface(s, this.size)
    this.made.clear()
    this.taken.length = 0
  }
}

const FLAT: ReadonlySet<MatId> = new Set<MatId>(['ground', 'road', 'paving', 'glow'])

/**
 * The whole city. Throws, naming every fault, if the blueprint does not fit together (`validateBlueprint` asks
 * without building). The same blueprint always gives the same city.
 */
export function composeCityScene(blueprint: CityBlueprint, registries: CityRegistries = {}): CityScene {
  const problems = validateBlueprint(blueprint)
  if (problems.length > 0) throw new Error(`City "${blueprint.id}" cannot be built:\n- ${problems.join('\n- ')}`)

  const plan = planCity(blueprint)
  const { theme, density, faction } = plan
  const group = new THREE.Group()
  group.name = `city-${plan.blueprintId}`
  const surfaces = surfacesOf(theme)
  const wardrobe = new Wardrobe(surfaces, SURFACE_SIZE[density])
  const own: THREE.BufferGeometry[] = []
  const updates: ((dt: number) => void)[] = []
  const disposals: (() => void)[] = []
  const brought: Aabb[] = []
  const skip = new Set<string>()
  const context = (name: string): PieceContext => ({ faction, seed: seedOf(plan.seed, name), theme, density })

  /** Takes a registry's piece in; false if there was none. */
  const adopt = (made: BuiltPiece, at?: { x: number; y: number; z: number; yaw: number }, covers: readonly PlannedPlot[] = []): boolean => {
    const piece = open(made)
    if (!piece) return false
    // In a holder, so a piece that has turned or moved itself keeps that.
    const holder = new THREE.Group()
    if (at) {
      holder.position.set(at.x, at.y, at.z)
      holder.rotation.y = at.yaw
    }
    holder.add(piece.object)
    group.add(holder)
    if (piece.update) updates.push(piece.update)
    disposals.push(piece.dispose ?? (() => freeGeometry(piece.object)))
    if (piece.colliders) {
      brought.push(...piece.colliders)
      for (const p of covers) skip.add(p.id)
    }
    return true
  }

  const writer = new CityWriter(surfaces, FINENESS[density])
  const taken = new Set<string>()
  for (const d of plan.districts) {
    const place = { x: d.x, y: plan.origin.y, z: d.z, yaw: d.yaw }
    const build = registries.districts?.[d.kind]
    if (build && adopt(build({ ...context(d.id), district: d, width: d.width, depth: d.depth }), place, d.plots)) {
      taken.add(d.id)
      continue
    }
    for (const p of d.plots) {
      const { width, depth, height } = p
      const made = registries.plots?.[p.kind]?.({ ...context(p.id), seed: p.seed, plot: p, width, depth, height })
      if (!adopt(made, p, [p])) drawPlot(writer, theme, density, p)
    }
  }
  // A district that came whole brought its own dressing.
  plan.props = plan.props.filter((p) => !taken.has(p.owner))

  if (!adopt(registries.roads?.({ ...context('roads'), roads: plan.roads, y: plan.origin.y }))) {
    const flats = plan.districts.filter((d) => !taken.has(d.id)).flatMap((d) => d.plots.filter((p) => p.kind === 'court' || p.kind === 'yard'))
    drawRoads(writer, theme, density, plan.origin.y, plan.roads, flats)
  }
  if (registries.ground !== false && !adopt(registries.ground?.({ ...context('ground'), plan }))) drawGround(writer, plan)

  for (const [mat, geometry] of writer.finish()) {
    own.push(geometry)
    const mesh = new THREE.Mesh(geometry, wardrobe.get(mat))
    mesh.name = `city-${mat}`
    mesh.castShadow = !FLAT.has(mat)
    mesh.receiveShadow = mat !== 'glow'
    group.add(mesh)
  }

  const instances: THREE.InstancedMesh[] = []
  for (const kind of new Set(plan.props.map((p) => p.kind))) {
    const matrices = plan.props
      .filter((p) => p.kind === kind)
      .map((p) => new THREE.Matrix4().makeRotationY(p.yaw).scale(new THREE.Vector3().setScalar(p.scale)).setPosition(p.x, p.y, p.z))
    const scatter = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], cast: boolean, receive: boolean): void => {
      own.push(g)
      const mesh = new THREE.InstancedMesh(g, m, matrices.length)
      mesh.name = `prop-${kind}`
      matrices.forEach((x, i) => mesh.setMatrixAt(i, x))
      mesh.castShadow = cast
      mesh.receiveShadow = receive
      mesh.computeBoundingSphere()
      instances.push(mesh)
      group.add(mesh)
    }
    const piece = open(registries.props?.[kind]?.({ ...context(`prop-${kind}`), kind }))
    if (piece) {
      piece.object.updateMatrixWorld(true)
      piece.object.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) scatter(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mesh.material, mesh.castShadow, mesh.receiveShadow)
      })
      if (piece.update) updates.push(piece.update)
      disposals.push(piece.dispose ?? (() => freeGeometry(piece.object)))
      continue
    }
    const w = new CityWriter(surfaces, FINENESS[density])
    drawProp(w, theme, density, kind, seedOf(plan.seed, `prop-${kind}`))
    for (const [mat, g] of w.finish()) scatter(g, wardrobe.get(mat), mat !== 'glow' && density !== 'low', mat !== 'glow')
  }

  let gone = false
  return {
    group,
    plan,
    colliders: [...collectColliders(plan, skip), ...brought],
    estimate: estimateCityBudget(plan, registries.costs),
    budget: measureCityBudget(group),
    update(dt) {
      if (!gone) for (const u of updates) u(dt)
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const d of disposals) d()
      for (const m of instances) m.dispose()
      for (const g of own) g.dispose()
      wardrobe.dispose()
    },
  }
}

/** Shapes only: a registry's materials and pictures may be shared with something else. */
function freeGeometry(root: THREE.Object3D): void {
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose()
  })
}

/** Beaten earth over the city's whole ground, uneven in tone. */
function drawGround(w: CityWriter, plan: CityPlan): void {
  const n = 12
  const [a, b, c, d] = plan.ground
  const at = (u: number, v: number): V3 => {
    const x = (p: { x: number; z: number }, q: { x: number; z: number }, k: 'x' | 'z'): number => p[k] + (q[k] - p[k]) * u
    return [x(d, c, 'x') + (x(a, b, 'x') - x(d, c, 'x')) * v, 0, x(d, c, 'z') + (x(a, b, 'z') - x(d, c, 'z')) * v]
  }
  w.begin(0, plan.origin.y, 0, 0).sheet(
    'ground',
    Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => at(i / n, j / n))),
    plan.theme.palette.ground,
  )
}
