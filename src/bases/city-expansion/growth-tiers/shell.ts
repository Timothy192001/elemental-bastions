// The growing city itself: draws a blueprint and carries it over to another tier while it is being looked at. Add
// `root` to a scene, call `update` each frame, `upgradeTo` to grow, `dispose` when done.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { citySolids, getCityTierBlueprint, isCityTier } from './blueprint.ts'
import { groundFront, moveStart, standing } from './growth.ts'
import { CITY_FOUNDATION_DEPTH, groundGeometry, waterGeometry } from './ground.ts'
import { makeCityMaterial, makeCityTextures, makeCityWater, type CityMaterial, type CityTextures } from './material.ts'
import { drawPiece } from './pieces.ts'
import { cityPlacements, placementKey, type Placement } from './placements.ts'
import type { CitySolid, CityTier, CityTierBlueprint } from './types.ts'
import { computeUnlockDelta, type CityUnlockDelta } from './unlock.ts'

export type CityQuality = 'low' | 'medium' | 'high'

/** `size`: texture pixels a tile. `detail`: metres within which pieces are drawn in full. */
const QUALITY: Readonly<Record<CityQuality, Readonly<{ size: number; detail: number; trees: number }>>> = {
  low: { size: 128, detail: 26, trees: 0.45 },
  medium: { size: 128, detail: 45, trees: 0.75 },
  high: { size: 256, detail: 85, trees: 1 },
}
/** Metres across a culling cell. */
const CELL = 132
/** Pieces with fewer copies than this are not split into cells. */
const SPLIT_FROM = 24
/** How far the camera moves before it is worked out again which pieces are near. */
const RESORT = 3

/** Too small for its shadow to be missed. */
const NO_SHADOW = new Set(['dummy', 'rack', 'target', 'fence', 'crates', 'rail', 'lamp', 'stairs', 'well'])

/** A piece of the city starting to rise or sink, for dust and sound. */
export interface CityPieceEvent {
  id: string
  piece: string
  kind: 'rise' | 'sink'
  /** Where, in the city's own metres. */
  x: number
  z: number
  height: number
}

export interface CityShellHooks {
  onUpgradeStart?(delta: CityUnlockDelta, next: CityTierBlueprint): void
  /** `share` runs from 0 to 1. */
  onUpgradeProgress?(share: number): void
  onPieceMove?(e: CityPieceEvent): void
  onUpgradeEnd?(blueprint: CityTierBlueprint): void
}

export interface CityShellConfig extends CityShellHooks {
  faction: FactionId
  /** A whole number; 1 if left out. */
  seed?: number
  /** 1 if left out. */
  tier?: CityTier
  quality?: CityQuality
  shadows?: boolean
}

export interface UpgradeOptions {
  /** How long it takes; 0 is at once. Left out, `computeUnlockDelta(...).seconds`. */
  seconds?: number
}

export interface CityShellInfo {
  tier: CityTier
  pieces: number
  meshes: number
  /** Handed to the renderer now, before it leaves out what is off screen. */
  triangles: number
  /** With every piece drawn in full, and as far copies. */
  trianglesNear: number
  trianglesFar: number
  upgrading: boolean
}

export interface CityShell {
  readonly root: THREE.Group
  /** The plan of the tier it is, or is becoming. */
  readonly blueprint: CityTierBlueprint
  readonly tier: CityTier
  readonly upgrading: boolean
  /** What stops a walker at the present tier (at once, not when the last wall has risen). */
  solids(): readonly CitySolid[]
  /** Call each frame; the camera decides what is drawn in full (without one, everything is). */
  update(dt: number, camera?: THREE.Camera): void
  /** Start growing (or shrinking) to a tier; one already under way is finished first. Null if it is that tier already. */
  upgradeTo(tier: CityTier, options?: UpgradeOptions): CityUnlockDelta | null
  /** Bring an upgrade under way to its end now. */
  finishUpgrade(): void
  /** Draw the pieces of a tier ahead of time, `most` new ones a call, so `upgradeTo` does not stall; true when all are ready. */
  prepare(tier: CityTier, most?: number): boolean
  /** How bright windows and fires are: about 0.6 by day, 2 at night. */
  setGlow(k: number): void
  info(): CityShellInfo
  dispose(): void
}

// ---------- what cities of one faction share ----------

interface PieceShapes {
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry
}

interface Kit {
  textures: CityTextures
  shapes: Map<string, PieceShapes>
  users: number
}

const kits = new Map<string, Kit>()

function takeKit(key: string, faction: FactionId, size: number): Kit {
  let kit = kits.get(key)
  if (!kit) {
    kit = { textures: makeCityTextures(faction, size), shapes: new Map(), users: 0 }
    kits.set(key, kit)
  }
  kit.users++
  return kit
}

function giveKit(key: string): void {
  const kit = kits.get(key)
  if (!kit || --kit.users > 0) return
  kits.delete(key)
  for (const s of kit.shapes.values()) {
    s.near.dispose()
    s.far.dispose()
  }
  kit.textures.colour.dispose()
  kit.textures.detail.dispose()
  kit.textures.ripples.dispose()
}

/** How many sets of shared shapes and textures are held: 0 once every city is disposed. */
export function sharedCityKits(): number {
  return kits.size
}

function shapesOf(kit: Kit, faction: FactionId, piece: string): PieceShapes {
  let s = kit.shapes.get(piece)
  if (!s) {
    s = { near: drawPiece(piece, faction, false).geometry(), far: drawPiece(piece, faction, true).geometry() }
    kit.shapes.set(piece, s)
  }
  return s
}

// ---------- the pieces standing ----------

interface Moving {
  kind: 'rise' | 'sink'
  start: number
  height: number
  y: number
  told: boolean
  place: Placement
}

/** All the copies of one kind of piece: the near ones in one mesh, drawn in full; the rest plain, in cells. */
interface Batch {
  shapes: PieceShapes
  /** Every copy's matrix and colour, in the order of `places`. */
  matrices: Float32Array
  colours: Float32Array
  places: readonly Placement[]
  cellOf: Uint16Array
  near: THREE.InstancedMesh
  cells: THREE.InstancedMesh[]
  moving: Moving[] | null
}

interface Floor {
  mesh: THREE.Mesh
  look: CityMaterial
  water: THREE.Mesh | null
}

/** Where a piece waits before it rises: left out of the drawing altogether. */
const BURIED = -1e4
const UP = new THREE.Vector3(0, 1, 0)

export function buildProgressiveCityShell(config: CityShellConfig): CityShell {
  const { faction } = config
  const seed = config.seed ?? 1
  const quality = QUALITY[config.quality ?? 'high']
  const shadows = config.shadows ?? true
  let blueprint = getCityTierBlueprint(config.tier ?? 1, faction, seed)

  const kitKey = `${faction}:${quality.size}`
  const kit = takeKit(kitKey, faction, quality.size)
  const look = makeCityMaterial(faction, kit.textures)
  const water = makeCityWater(faction, kit.textures)
  const root = new THREE.Group()
  root.name = `city-${faction}-${seed}`

  let batches: Batch[] = []
  let floor = layFloor(blueprint)
  let clock = 0
  let gone = false
  let change: { from: CityTierBlueprint; old: Floor; seconds: number; at: number; far: number; places: Placement[] } | null = null
  let solidList: CitySolid[] | null = null
  let placed = placesOf(blueprint)

  const m = new THREE.Matrix4()
  const pos = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const eye = new THREE.Vector3()
  const sortedAt = new THREE.Vector3()
  let watched = false
  let stale = true

  function placesOf(bp: CityTierBlueprint): Placement[] {
    const all = cityPlacements(bp)
    return quality.trees >= 1 ? all : all.filter((p) => p.piece !== 'tree' || p.tone < quality.trees)
  }

  function layFloor(bp: CityTierBlueprint): Floor {
    const own = makeCityMaterial(faction, kit.textures)
    own.glow.value = look.glow.value
    const mesh = new THREE.Mesh(groundGeometry(bp), own.material)
    mesh.name = 'city-floor'
    mesh.receiveShadow = shadows
    root.add(mesh)
    const wet = waterGeometry(bp)
    let surface: THREE.Mesh | null = null
    if (wet) {
      surface = new THREE.Mesh(wet, water.material)
      surface.name = 'city-canal'
      surface.receiveShadow = shadows
      root.add(surface)
    }
    return { mesh, look: own, water: surface }
  }

  function liftFloor(f: Floor): void {
    f.mesh.removeFromParent()
    f.mesh.geometry.dispose()
    f.look.material.dispose()
    if (f.water) {
      f.water.removeFromParent()
      f.water.geometry.dispose()
    }
  }

  /** Stand pieces up, one batch for each kind. */
  function stand(places: readonly Placement[], moves: ((p: Placement) => 'rise' | 'sink') | null, far: number): void {
    const kinds = new Map<string, Placement[]>()
    for (const p of places) {
      const list = kinds.get(p.piece)
      if (list) list.push(p)
      else kinds.set(p.piece, [p])
    }
    for (const [piece, list] of kinds) {
      const shapes = shapesOf(kit, faction, piece)
      const matrices = new Float32Array(list.length * 16)
      const colours = new Float32Array(list.length * 3)
      const cellOf = new Uint16Array(list.length)
      const split = list.length >= SPLIT_FROM && blueprint.halfExtent > CELL * 0.6
      const cellIds = new Map<string, number>()
      const counts: number[] = []
      list.forEach((p, i) => {
        m.compose(pos.set(p.x, p.y, p.z), turn.setFromAxisAngle(UP, p.yaw), size.set(p.sx, p.sy, p.sz)).toArray(matrices, i * 16)
        // No two houses quite the same: some warmer, some greyer, some newer.
        const k = 0.84 + p.tone * 0.26
        const warm = (((p.tone * 7.3) % 1) - 0.5) * 0.09
        colours.set([k * (1 + warm), k, k * (1 - warm)], i * 3)
        const cell = split ? `${Math.round(p.x / CELL)},${Math.round(p.z / CELL)}` : ''
        let c = cellIds.get(cell)
        if (c === undefined) {
          c = counts.push(0) - 1
          cellIds.set(cell, c)
        }
        counts[c]++
        cellOf[i] = c
      })
      const make = (shape: THREE.BufferGeometry, room: number, name: string): THREE.InstancedMesh => {
        const mesh = new THREE.InstancedMesh(shape, look.material, room)
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3)
        mesh.name = name
        mesh.castShadow = shadows && !NO_SHADOW.has(piece.split(':')[0])
        mesh.receiveShadow = shadows
        root.add(mesh)
        return mesh
      }
      const near = make(shapes.near, list.length, `city-${piece}`)
      const cells = counts.map((n, c) => make(shapes.far, n, `city-${piece}-far-${c}`))
      // A cell's bounds hold all its pieces where they come to stand, whichever of them it is drawing.
      const fill = counts.map(() => 0)
      cellOf.forEach((c, i) => cells[c].setMatrixAt(fill[c]++, m.fromArray(matrices, i * 16)))
      for (const c of cells) c.computeBoundingSphere()
      const tall = shapes.near.boundingBox ? shapes.near.boundingBox.max.y : 10
      const moving = moves
        ? list.map((p): Moving => {
            const way = moves(p)
            return {
              kind: way, start: moveStart(way, Math.max(Math.abs(p.x), Math.abs(p.z)) / far), height: tall * p.sy + CITY_FOUNDATION_DEPTH, y: p.y, told: false, place: p,
            }
          })
        : null
      batches.push({ shapes, matrices, colours, places: list, cellOf, near, cells, moving })
    }
    stale = true
  }

  function clear(): void {
    for (const b of batches) {
      for (const mesh of [b.near, ...b.cells]) {
        mesh.removeFromParent()
        mesh.dispose()
      }
    }
    batches = []
  }

  /** Share the pieces out between the full and the plain meshes; with no camera yet, all are drawn in full. */
  function sort(): void {
    stale = false
    sortedAt.copy(eye)
    for (const b of batches) {
      const reach = quality.detail + (b.shapes.near.boundingSphere?.radius ?? 0)
      let n = 0
      const fill = b.cells.map(() => 0)
      const copy = (mesh: THREE.InstancedMesh, to: number, i: number): void => {
        mesh.instanceMatrix.array.set(b.matrices.subarray(i * 16, i * 16 + 16), to * 16)
        mesh.instanceColor?.array.set(b.colours.subarray(i * 3, i * 3 + 3), to * 3)
      }
      b.places.forEach((p, i) => {
        // Not out of the ground yet, or gone into it.
        if (b.matrices[i * 16 + 13] <= BURIED) return
        if (!watched || Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) < reach) copy(b.near, n++, i)
        else {
          const c = b.cellOf[i]
          copy(b.cells[c], fill[c]++, i)
        }
      })
      b.near.count = n
      b.cells.forEach((c, i) => { c.count = fill[i] })
      for (const mesh of [b.near, ...b.cells]) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      if (n > 0) b.near.computeBoundingSphere()
    }
  }

  /** Put everything that is moving where it is at this point of the change. */
  function pose(at: number): void {
    if (!change) return
    for (const b of batches) {
      if (!b.moving) continue
      b.moving.forEach((v, i) => {
        const up = standing(v.kind, v.start, at)
        b.matrices[i * 16 + 13] = up <= 0 ? BURIED : v.y - (1 - up) * v.height
        if (!v.told && at >= v.start) {
          v.told = true
          config.onPieceMove?.({ id: v.place.id, piece: v.place.piece, kind: v.kind, x: v.place.x, z: v.place.z, height: v.height })
        }
      })
    }
    stale = true
    const front = groundFront(at) * change.far
    floor.look.clip.value.set(-1e6, front)
    change.old.look.clip.value.set(front, 1e6)
    const canal = blueprint.canals[0] ?? change.from.canals[0]
    if (canal) {
      const laid = front > canal.half
      if (floor.water) floor.water.visible = laid
      if (change.old.water) change.old.water.visible = !laid
    }
  }

  function settle(): void {
    if (!change) return
    pose(1)
    const done = change
    change = null
    liftFloor(done.old)
    floor.look.clip.value.set(-1e6, 1e6)
    if (floor.water) floor.water.visible = true
    placed = done.places
    clear()
    stand(placed, null, 1)
    sort()
    config.onUpgradeProgress?.(1)
    config.onUpgradeEnd?.(blueprint)
  }

  stand(placed, null, 1)
  sort()

  return {
    root,
    get blueprint() {
      return blueprint
    },
    get tier() {
      return blueprint.tier
    },
    get upgrading() {
      return change !== null
    },
    solids() {
      solidList ??= citySolids(blueprint)
      return solidList
    },
    update(dt, camera) {
      if (gone) return
      clock += dt
      water.update(clock)
      if (change) {
        change.at = Math.min(1, change.at + dt / change.seconds)
        if (change.at >= 1) settle()
        else {
          pose(change.at)
          config.onUpgradeProgress?.(change.at)
        }
      }
      // A hook may have disposed of the city.
      if (gone) return
      if (!camera) {
        if (stale) sort()
        return
      }
      root.updateWorldMatrix(true, false)
      root.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
      if (!watched || eye.distanceTo(sortedAt) > RESORT) stale = true
      watched = true
      if (stale) sort()
    },
    upgradeTo(tier, options = {}) {
      if (gone) throw new Error('This city has been disposed of')
      if (!isCityTier(tier)) throw new RangeError(`City tier must be 1 to 5, not ${String(tier)}`)
      settle()
      if (tier === blueprint.tier) return null
      const from = blueprint
      const delta = computeUnlockDelta(from.tier, tier)
      blueprint = getCityTierBlueprint(tier, faction, seed)
      solidList = null
      const next = placesOf(blueprint)
      const before = new Set(placed.map(placementKey))
      const after = new Set(next.map(placementKey))
      const sinking = new Set(placed.filter((p) => !after.has(placementKey(p))))
      const rising = next.filter((p) => !before.has(placementKey(p)))
      const far = Math.max(from.halfExtent, blueprint.halfExtent)
      const old = floor
      floor = layFloor(blueprint)
      change = { from, old, seconds: Math.max(1e-6, options.seconds ?? delta.seconds), at: 0, far, places: next }
      clear()
      stand(placed.filter((p) => !sinking.has(p)), null, 1)
      stand([...sinking, ...rising], (p) => (sinking.has(p) ? 'sink' : 'rise'), far)
      config.onUpgradeStart?.(delta, blueprint)
      if (options.seconds === 0) settle()
      else {
        pose(0)
        sort()
      }
      return delta
    },
    finishUpgrade: settle,
    prepare(tier, most = Infinity) {
      if (gone) return true
      let left = most
      for (const p of cityPlacements(getCityTierBlueprint(tier, faction, seed))) {
        if (kit.shapes.has(p.piece)) continue
        if (left-- <= 0) return false
        shapesOf(kit, faction, p.piece)
      }
      return true
    },
    setGlow(k) {
      look.glow.value = k
      floor.look.glow.value = k
      water.setGlow(k)
      if (change) change.old.look.glow.value = k
    },
    info() {
      const out: CityShellInfo = { tier: blueprint.tier, pieces: 0, meshes: 0, triangles: 0, trianglesNear: 0, trianglesFar: 0, upgrading: change !== null }
      for (const b of batches) {
        const near = b.shapes.near.getAttribute('position').count / 3
        const far = b.shapes.far.getAttribute('position').count / 3
        out.pieces += b.places.length
        out.trianglesNear += near * b.places.length
        out.trianglesFar += far * b.places.length
        for (const mesh of [b.near, ...b.cells]) if (mesh.visible) out.meshes++
        out.triangles += near * b.near.count + b.cells.reduce((n, c) => n + far * c.count, 0)
      }
      return out
    },
    dispose() {
      if (gone) return
      gone = true
      clear()
      liftFloor(floor)
      if (change) liftFloor(change.old)
      change = null
      look.material.dispose()
      water.dispose()
      root.removeFromParent()
      root.clear()
      giveKit(kitKey)
    },
  }
}
