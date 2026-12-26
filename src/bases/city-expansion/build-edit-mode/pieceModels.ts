// The player's pieces as the city draws them: houses and props through the modules' own instanced sets (with their
// levels of detail), walls, towers, statues and banners as one instanced mesh for each part of a kind.
import * as THREE from 'three'
import { createFactionBanner, createGuardianStatue, type Landmark } from '../../city-details/banners-emblems-water/index.ts'
import { createBuilding, createDistrict, type BuildingDistrict, type DistrictLot, type ModularBuilding } from '../../city-details/modular-buildings/index.ts'
import { StreetPropCluster, StreetPropLibrary, propColliders, type PropPlacement } from '../../city-details/street-props/index.ts'
import { createFortressWallSegment, createWatchtower, type FortressModule } from '../../city-details/walls-gates-towers/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseCollider, PolyCollider } from '../../walker/index.ts'
import { pieceInfo, type PieceKind } from './catalog.ts'
import { pieceArea, type Piece } from './placementGrid.ts'

export interface ModelOptions {
  faction: FactionId
  /** The city's own, so that its houses and these are one shape in memory. */
  seed: number
  groundAt(x: number, z: number): number
  shadows: boolean
  /** The light versions, for phones. */
  low: boolean
  /** Metres at which houses get plainer (`CITY_QUALITY.ranges`). */
  ranges?: readonly [number, number]
}

/** One mesh of a module that is drawn many times. */
interface Part {
  mesh: THREE.Mesh
  /** where it lies in the module, once for each copy the module itself has */
  at: THREE.Matrix4[]
  tint: (THREE.Color | null)[]
}
interface Kind {
  parts: Part[]
  set: THREE.InstancedMesh[]
  room: number
  update(dt: number): void
  dispose(): void
}

const UP = new THREE.Vector3(0, 1, 0)

function partsOf(root: THREE.Object3D): Part[] {
  root.updateMatrixWorld(true)
  const out: Part[] = []
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const part: Part = { mesh: o, at: [], tint: [] }
    if (o instanceof THREE.InstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        const m = new THREE.Matrix4()
        o.getMatrixAt(i, m)
        part.at.push(m.premultiply(o.matrixWorld))
        const c = o.instanceColor && new THREE.Color()
        if (c) o.getColorAt(i, c)
        part.tint.push(c)
      }
    } else {
      part.at.push(o.matrixWorld.clone())
      part.tint.push(null)
    }
    out.push(part)
  })
  return out
}

const poly = (area: readonly { x: number; z: number }[], height: number): PolyCollider => ({ kind: 'poly', height, points: area.map((p) => [p.x, p.z] as const) })

export class PieceModels {
  readonly group = new THREE.Group()
  private readonly o: ModelOptions
  private readonly kinds = new Map<PieceKind, Kind>()
  private readonly library: StreetPropLibrary
  private readonly shapes = new Map<string, ModularBuilding>()
  private houses: BuildingDistrict | null = null
  private houseKey = ''
  private props: StreetPropCluster | null = null
  private propKey = ''
  private time = 0
  private night = -1
  private gone = false

  constructor(o: ModelOptions) {
    this.o = o
    this.group.name = 'build-pieces'
    this.library = new StreetPropLibrary({ theme: o.faction, seed: o.seed, textureSize: o.low ? 512 : 1024 })
  }

  /** Draws exactly these. Only what changed is made anew. */
  show(pieces: readonly Piece[]): void {
    const { o } = this
    const lots: DistrictLot[] = []
    const props: PropPlacement[] = []
    const others = new Map<PieceKind, Piece[]>()
    for (const p of pieces) {
      const { source } = pieceInfo(p.kind)
      if (source.by === 'building') lots.push({ prefab: source.prefab, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale, variant: p.variant })
      else if (source.by === 'prop') props.push({ kind: source.prop, x: p.x, y: o.groundAt(p.x, p.z), z: p.z, yaw: p.yaw, scale: p.scale, variant: p.variant })
      else others.set(p.kind, [...(others.get(p.kind) ?? []), p])
    }
    const houseKey = JSON.stringify(lots)
    if (houseKey !== this.houseKey) {
      this.houseKey = houseKey
      // (the new set first: what both have stays in memory)
      const was = this.houses
      this.houses = lots.length ? createDistrict({ faction: o.faction, seed: o.seed, lots, ranges: o.ranges }) : null
      if (this.houses) {
        this.houses.setNight(Math.max(0, this.night))
        if (!o.shadows) this.houses.traverse((m) => { m.castShadow = false })
        this.group.add(this.houses)
      }
      was?.dispose()
    }
    const propKey = JSON.stringify(props)
    if (propKey !== this.propKey) {
      this.propKey = propKey
      this.props?.dispose()
      this.props = props.length ? new StreetPropCluster({ library: this.library, placements: props, shadows: o.shadows }) : null
      if (this.props) this.group.add(this.props.group)
    }
    for (const kind of new Set([...this.kinds.keys(), ...others.keys()])) this.fill(this.kindOf(kind), others.get(kind) ?? [])
  }

  private fill(k: Kind, list: readonly Piece[]): void {
    if (list.length > k.room) {
      for (const m of k.set) m.removeFromParent().dispose()
      k.room = Math.ceil(list.length / 8) * 8
      k.set = k.parts.map(({ mesh, at, tint }) => {
        const m = new THREE.InstancedMesh(mesh.geometry, mesh.material, k.room * at.length)
        if (tint.some(Boolean)) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(k.room * at.length * 3).fill(1), 3)
        if (mesh.customDepthMaterial) m.customDepthMaterial = mesh.customDepthMaterial
        m.name = mesh.name
        m.castShadow = this.o.shadows && mesh.castShadow
        m.receiveShadow = mesh.receiveShadow
        m.renderOrder = mesh.renderOrder
        this.group.add(m)
        return m
      })
    }
    const place = new THREE.Matrix4()
    const at = new THREE.Matrix4()
    const spot = new THREE.Vector3()
    const turn = new THREE.Quaternion()
    const size = new THREE.Vector3()
    k.set.forEach((m, n) => {
      const part = k.parts[n]
      let i = 0
      for (const p of list) {
        place.compose(spot.set(p.x, this.heightOf(p), p.z), turn.setFromAxisAngle(UP, p.yaw), size.setScalar(p.scale ?? 1))
        part.at.forEach((own, j) => {
          m.setMatrixAt(i, at.multiplyMatrices(place, own))
          const c = part.tint[j]
          if (c) m.setColorAt(i, c)
          i++
        })
      }
      m.count = i
      m.visible = i > 0
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      if (i) m.computeBoundingSphere()
    })
  }

  /** Houses and walls have foundations and stand level; small things stand on the paving. */
  heightOf(p: Piece): number {
    return pieceInfo(p.kind).group === 'decoration' ? this.o.groundAt(p.x, p.z) : 0
  }

  private kindOf(kind: PieceKind): Kind {
    let k = this.kinds.get(kind)
    if (k) return k
    const { faction, seed, low } = this.o
    const { source } = pieceInfo(kind)
    const fort = (m: FortressModule): Kind => ({ parts: partsOf(m.group), set: [], room: 0, update: () => {}, dispose: () => m.dispose() })
    const mark = (m: Landmark): Kind => ({ parts: partsOf(m.object), set: [], room: 0, update: (dt) => m.update(dt), dispose: () => m.dispose() })
    const usual = { faction, seed, detail: low ? 'lite' : 'full', textureSize: low ? 256 : 512 } as const
    if (source.by === 'wall') k = fort(createFortressWallSegment({ ...usual, wallLength: source.length, height: source.height, thickness: source.thickness }))
    else if (source.by === 'tower') k = fort(createWatchtower({ ...usual, radius: source.radius, height: source.height }))
    else if (source.by === 'statue') k = mark(createGuardianStatue({ faction, seed, detail: low ? 'low' : 'medium' }))
    else if (source.by === 'banner') k = mark(createFactionBanner({ faction, seed, detail: low ? 'low' : 'medium' }, { kind: 'war' }))
    else throw new Error(`${kind} is drawn by its own set`)
    this.kinds.set(kind, k)
    return k
  }

  /** The shapes of one piece for its ghost, in its own frame. They stay this object's: draw them, do not free them. */
  ghostShapes(p: Piece): { geometry: THREE.BufferGeometry; at: THREE.Matrix4 }[] {
    const { source } = pieceInfo(p.kind)
    const size = new THREE.Matrix4().makeScale(p.scale ?? 1, p.scale ?? 1, p.scale ?? 1)
    if (source.by === 'prop') return [{ geometry: this.library.geometry(source.prop, p.variant, 'far'), at: size }]
    if (source.by === 'building') {
      const key = `${source.prefab}:${p.variant ?? 0}`
      let b = this.shapes.get(key)
      if (!b) this.shapes.set(key, (b = createBuilding(source.prefab, { faction: this.o.faction, seed: this.o.seed, variant: p.variant, detail: 'far' })))
      return partsOf(b).map((s) => ({ geometry: s.mesh.geometry, at: size }))
    }
    return this.kindOf(p.kind).parts.flatMap((s) => s.at.map((at) => ({ geometry: s.mesh.geometry, at: size.clone().multiply(at) })))
  }

  /** What stops a walker, for the pieces shown last. */
  colliders(pieces: readonly Piece[]): BaseCollider[] {
    const out: BaseCollider[] = []
    // (a house's own walls count as far up as it goes, or the camera would look in; its height among its solids is its plinth's)
    for (const b of this.houses?.buildings ?? []) {
      for (const s of b.solids) {
        const [p, q, r] = s.area
        const wide = Math.hypot(q.x - p.x, q.z - p.z) * Math.hypot(r.x - q.x, r.z - q.z) > 16
        out.push(poly(s.area, Math.max(s.height, wide ? 8 : 0)))
      }
    }
    const props: PropPlacement[] = []
    for (const p of pieces) {
      const { source, spur, height } = pieceInfo(p.kind)
      if (source.by === 'prop') props.push({ kind: source.prop, x: p.x, z: p.z, yaw: p.yaw, scale: p.scale, variant: p.variant })
      else if (source.by !== 'building') {
        out.push(poly(pieceArea(p), height))
        if (spur) out.push(poly(pieceArea(p, spur), 3))
      }
    }
    return [...out, ...propColliders(props)]
  }

  /** `night` 0..1 lights the windows and lanterns. */
  update(dt: number, camera: THREE.Camera, night: number): void {
    this.time += dt
    if (Math.abs(night - this.night) > 0.02) {
      this.night = night
      this.houses?.setNight(night)
      this.library.setGlow(0.5 + night)
    }
    this.houses?.update(camera.position)
    this.props?.update(this.time, camera)
    for (const k of this.kinds.values()) if (k.set[0]?.visible) k.update(dt)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.group.removeFromParent()
    this.houses?.dispose()
    this.props?.dispose()
    for (const b of this.shapes.values()) b.dispose()
    for (const k of this.kinds.values()) {
      for (const m of k.set) m.dispose()
      k.dispose()
    }
    this.library.dispose()
  }
}

