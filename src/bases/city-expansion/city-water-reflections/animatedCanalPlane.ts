// Surfaces to put in a scene: any number of canals, pools, falls and seas, one mesh (one draw call) per liquid; and a new
// skin for the channels a city already has.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { FACTION_LIQUIDS, LIQUIDS, type LiquidId, type LiquidQuality } from './liquids.ts'
import { LIQUID_ORDER, LiquidMaterials } from './factionLiquidMaterials.ts'
import { appendSurface, surfaceArrays, type SurfaceArrays, type SurfacePlace, type SurfaceShape } from './surfaceShapes.ts'

export type LiquidSurface = SurfaceShape & SurfacePlace & { liquid: LiquidId }

export interface LiquidOptions {
  quality?: LiquidQuality
  /** share one set between several makers; whoever made it updates and frees it */
  materials?: LiquidMaterials
}

export interface LiquidPiece {
  group: THREE.Group
  stats: { drawCalls: number; triangles: number }
  /** seconds */
  update(dt: number): void
  dispose(): void
}

export function createCityLiquids(surfaces: readonly LiquidSurface[], o: LiquidOptions = {}): LiquidPiece {
  const byLiquid = new Map<LiquidId, SurfaceArrays>()
  for (const s of surfaces) {
    const look = LIQUIDS[s.liquid]
    if (!look) throw new Error(`No liquid ${String(s.liquid)}`)
    let all = byLiquid.get(s.liquid)
    if (!all) byLiquid.set(s.liquid, (all = { position: [], normal: [], flow: [], index: [] }))
    appendSurface(all, surfaceArrays(s, look.swell > 0), s)
  }
  const mats = o.materials ?? new LiquidMaterials(o.quality)
  const group = new THREE.Group()
  group.name = 'city-liquids'
  const stats = { drawCalls: byLiquid.size, triangles: 0 }
  const shapes: THREE.BufferGeometry[] = []
  for (const [id, a] of byLiquid) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(a.normal, 3))
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(a.flow, 4))
    g.setIndex(a.index)
    g.computeBoundingSphere()
    if (g.boundingSphere) g.boundingSphere.radius += LIQUIDS[id].swell
    const mesh = new THREE.Mesh(g, mats.get(id))
    mesh.name = `liquid-${id}`
    mesh.receiveShadow = true
    mesh.renderOrder = LIQUID_ORDER[LIQUIDS[id].family]
    mesh.matrixAutoUpdate = false
    group.add(mesh)
    shapes.push(g)
    stats.triangles += a.index.length / 3
  }
  let gone = false
  return {
    group,
    stats,
    update(dt) {
      if (!o.materials && !gone) mats.update(dt)
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const g of shapes) g.dispose()
      if (!o.materials) mats.dispose()
    },
  }
}

/** One stretch of a faction's channel along z, centred at y = 0. */
export function createAnimatedCanalPlane(
  faction: FactionId,
  o: LiquidOptions & SurfacePlace & { width?: number; length?: number; liquid?: LiquidId; closed?: boolean } = {},
): LiquidPiece {
  const { width = 2, length = 12, liquid = FACTION_LIQUIDS[faction].channel, closed = false, x, y, z, yaw } = o
  return createCityLiquids([{ liquid, shape: 'channel', width, length, banks: closed ? 'all' : 'sides', x, y, z, yaw }], o)
}

export interface DressedCanals {
  /** how many meshes wear the new surface; 0: nothing under `root` was a channel */
  count: number
  update(dt: number): void
  /** gives the old surfaces back. Call it before the city's ground is freed. */
  dispose(): void
}

/**
 * Puts these liquids on the channels that `ground-cobbles-paths` has already built (its meshes carry the same `aFlow`):
 * same meshes, same number of draw calls, nothing else touched.
 */
export function dressCityCanals(root: THREE.Object3D, faction: FactionId, o: LiquidOptions & { liquid?: LiquidId } = {}): DressedCanals {
  const mats = o.materials ?? new LiquidMaterials(o.quality)
  const id = o.liquid ?? FACTION_LIQUIDS[faction].channel
  const was: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[]; order: number }[] = []
  root.traverse((x) => {
    if (!(x instanceof THREE.Mesh) || !(x.geometry as THREE.BufferGeometry).getAttribute('aFlow')) return
    if (Array.isArray(x.material) || !String((x.material as THREE.Material).name).startsWith('cd-')) return
    was.push({ mesh: x, material: x.material, order: x.renderOrder })
    x.material = mats.get(id)
    x.renderOrder = LIQUID_ORDER[LIQUIDS[id].family]
  })
  let gone = false
  return {
    count: was.length,
    update(dt) {
      if (!o.materials && !gone) mats.update(dt)
    },
    dispose() {
      if (gone) return
      gone = true
      for (const w of was) {
        w.mesh.material = w.material
        w.mesh.renderOrder = w.order
      }
      if (!o.materials) mats.dispose()
    },
  }
}
