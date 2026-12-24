// A custom base drawn: every piece of a layout as instances of shared shapes in one shared material, on its plot.
// Knows nothing of editing, so a second city, a rival's or a copy with another seed, is just another one of these.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { lookOf, type PieceKind } from './catalog.ts'
import { CELL, PLOT_HALF, pieceRoll, spotOf, type BaseLayoutState, type PieceSpot } from './layout-state.ts'
import { Mason } from './mason.ts'
import { cityMaterial, type CityMaterial } from './material.ts'
import { makePiece } from './pieces.ts'
import { Pool } from './pool.ts'

export interface BaseCityOptions {
  /** Pixels a side of each painted surface. 256 is plenty from build height; 512 takes four times as long to paint. */
  textureSize?: number
  /** Most triangles spent on pieces drawn in full; the rest, farthest first, are drawn plainer. */
  triangles?: number
  /** Draw the plot's own ground, road and kerb. */
  ground?: boolean
  shadows?: boolean
}

export const geometryPool = new Pool<THREE.BufferGeometry>((g) => g.dispose())

const shapeKey = (faction: FactionId, kind: PieceKind, look: number, variant: number, plain: boolean): string => `${faction}|${kind}|${look}|${variant}|${plain ? 'far' : 'near'}`

/** Hands out piece shapes and remembers what it holds, so it can let go of all of it. */
export class ShapeShelf {
  private readonly held = new Map<string, THREE.BufferGeometry>()
  get(faction: FactionId, kind: PieceKind, level: number, variant: number, plain = false): THREE.BufferGeometry {
    const look = lookOf(level)
    const key = shapeKey(faction, kind, look, variant, plain)
    let g = this.held.get(key)
    if (!g) this.held.set(key, (g = geometryPool.take(key, () => makePiece(kind, faction, look, variant, plain))))
    return g
  }
  clear(): void {
    for (const key of this.held.keys()) geometryPool.give(key)
    this.held.clear()
  }
}

interface Batch {
  mesh: THREE.InstancedMesh
  used: number
}

const at = new THREE.Matrix4()
const tone = new THREE.Color()
const local = new THREE.Vector3()

export class BaseCity {
  readonly group = new THREE.Group()
  private layout: BaseLayoutState
  private readonly o: Required<BaseCityOptions>
  private skin: CityMaterial
  private readonly shapes = new ShapeShelf()
  private readonly batches = new Map<string, Batch>()
  private spots: PieceSpot[] = []
  private near = new Set<number>()
  private hidden: number | null = null
  private land: THREE.Mesh | null = null
  private landLevel = -1
  private glow = 1
  private readonly eye = new THREE.Vector3(0, 30, 40)

  constructor(layout: BaseLayoutState, options: BaseCityOptions = {}) {
    this.o = { textureSize: 256, triangles: 220_000, ground: true, shadows: true, ...options }
    this.layout = layout
    this.group.name = 'base-city'
    this.skin = cityMaterial(layout.faction, layout.seed, this.o.textureSize)
    this.setLayout(layout, null, true)
  }

  get material(): THREE.MeshStandardMaterial {
    return this.skin.material
  }

  /** Show this layout, leaving out the piece `hidden` (it is in hand). */
  setLayout(layout: BaseLayoutState, hidden: number | null = null, force = false): void {
    if (!force && layout === this.layout && hidden === this.hidden) return
    if (layout.faction !== this.layout.faction || layout.seed !== this.layout.seed) {
      this.dropBatches()
      this.shapes.clear()
      const next = cityMaterial(layout.faction, layout.seed, this.o.textureSize)
      this.skin.release()
      this.skin = next
      this.skin.setGlow(this.glow)
      if (this.land) this.land.material = next.material
    }
    this.layout = layout
    this.hidden = hidden
    this.spots = layout.pieces.filter((p) => p.id !== hidden).map((p) => spotOf(layout, p))
    if (this.o.ground && this.landLevel !== layout.plotLevel) this.makeLand()
    this.near = this.pickNear()
    this.fill()
  }

  /** Which pieces are worth drawing in full from where the camera is. */
  private pickNear(): Set<number> {
    const byDistance = this.spots
      .map((s) => ({ s, d: Math.hypot(s.x - this.eye.x, s.z - this.eye.z, this.eye.y) - Math.max(s.width, s.depth) }))
      .sort((a, b) => a.d - b.d)
    const near = new Set<number>()
    let left = this.o.triangles
    for (const { s } of byDistance) {
      left -= this.shapes.get(this.layout.faction, s.kind, s.level, s.variant).getAttribute('position').count / 3
      if (left < 0) break
      near.add(s.id)
    }
    return near
  }

  private fill(): void {
    for (const b of this.batches.values()) b.used = 0
    const wanted = new Map<string, PieceSpot[]>()
    for (const s of this.spots) {
      const key = shapeKey(this.layout.faction, s.kind, lookOf(s.level), s.variant, !this.near.has(s.id))
      const list = wanted.get(key)
      if (list) list.push(s)
      else wanted.set(key, [s])
    }
    for (const [key, list] of wanted) {
      const mesh = this.batch(key, list)
      list.forEach((s, i) => {
        mesh.setMatrixAt(i, at.makeRotationY(s.yaw).setPosition(s.x, 0, s.z))
        const k = 0.9 + pieceRoll(this.layout.seed, s.id, 1) * 0.2
        const warm = (pieceRoll(this.layout.seed, s.id, 2) - 0.5) * 0.06
        mesh.setColorAt(i, tone.setRGB(k + warm, k, k - warm))
      })
      mesh.count = list.length
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
      mesh.computeBoundingSphere()
      this.batches.get(key)!.used = list.length
    }
    for (const b of this.batches.values()) b.mesh.visible = b.used > 0
  }

  /** The instanced mesh of one shape, with room for them all; it doubles when it runs out. */
  private batch(key: string, list: readonly PieceSpot[]): THREE.InstancedMesh {
    const old = this.batches.get(key)
    if (old && old.mesh.instanceMatrix.count >= list.length) return old.mesh
    if (old) {
      this.group.remove(old.mesh)
      old.mesh.dispose()
    }
    const s = list[0]
    const shape = this.shapes.get(this.layout.faction, s.kind, s.level, s.variant, !this.near.has(s.id))
    let room = 4
    while (room < list.length) room *= 2
    const mesh = new THREE.InstancedMesh(shape, this.skin.material, room)
    mesh.name = key
    mesh.castShadow = this.o.shadows
    mesh.receiveShadow = this.o.shadows
    this.group.add(mesh)
    this.batches.set(key, { mesh, used: 0 })
    return mesh
  }

  private makeLand(): void {
    this.land?.geometry.dispose()
    if (this.land) this.group.remove(this.land)
    this.landLevel = this.layout.plotLevel
    this.land = new THREE.Mesh(plotGeometry(PLOT_HALF[this.landLevel]), this.skin.material)
    this.land.name = 'plot'
    this.land.receiveShadow = this.o.shadows
    this.group.add(this.land)
  }

  /** Once a frame, or whenever the camera moves: which pieces are drawn in full follows it. */
  update(camera: THREE.Vector3): void {
    this.group.worldToLocal(local.copy(camera))
    if (local.distanceToSquared(this.eye) < 9) return
    this.eye.copy(local)
    const near = this.pickNear()
    if (near.size === this.near.size && [...near].every((id) => this.near.has(id))) return
    this.near = near
    this.fill()
  }

  /** How bright windows, lamps and coals are: 1 by day, about 2.5 at night. Cities of the same faction and seed share it. */
  setGlow(k: number): void {
    this.glow = k
    this.skin.setGlow(k)
  }

  /** What one frame of it costs, shadows left out. */
  info(): { calls: number; triangles: number; pieces: number } {
    let calls = this.land ? 1 : 0
    let triangles = this.land ? this.land.geometry.getAttribute('position').count / 3 : 0
    for (const b of this.batches.values()) {
      if (!b.used) continue
      calls++
      triangles += (b.mesh.geometry.getAttribute('position').count / 3) * b.used
    }
    return { calls, triangles, pieces: this.spots.length }
  }

  private dropBatches(): void {
    for (const b of this.batches.values()) {
      this.group.remove(b.mesh)
      b.mesh.dispose()
    }
    this.batches.clear()
  }

  dispose(): void {
    this.dropBatches()
    this.shapes.clear()
    this.land?.geometry.dispose()
    this.land = null
    this.group.clear()
    this.group.removeFromParent()
    this.skin.release()
  }
}

/** The plot itself: earth, the paved gate road and arrival square, and a kerb round the rim. */
function plotGeometry(half: number): THREE.BufferGeometry {
  const m = new Mason()
  const size = half * CELL
  const flat = (w: number, d: number): THREE.BufferGeometry => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)
  m.shape(flat(size * 2, size * 2), 'ground', 0, 0, 0)
  m.shape(flat(CELL * 2, size), 'paver', 0, 0.035, size / 2)
  m.shape(flat(CELL * 4, CELL * 4), 'paver', 0, 0.04, 0)
  for (const k of [-1, 1]) {
    // Kerb stones along the road, and round the rim.
    for (let z = CELL * 2; z < size; z += CELL) m.block('dressed', 0.2, 0.12, CELL * 0.98, k * CELL, 0, z + CELL / 2, { cut: 0.02 })
  }
  for (let i = 0; i < 4; i++) {
    m.at(0, 0, 0, (i * Math.PI) / 2, () => {
      for (let x = -size; x < size; x += CELL * 2) m.block('dressed', CELL * 1.98, 0.34, 0.4, x + CELL, -0.08, size + 0.2, { cut: 0.05 })
    })
  }
  return m.finish()
}
