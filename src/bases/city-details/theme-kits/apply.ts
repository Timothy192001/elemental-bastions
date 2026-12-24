// Putting a theme on things: UVs in real metres, and swapping a whole group's materials.
import * as THREE from 'three'
import type { CityThemeKit } from './kit.ts'
import { SURFACE_IDS, SURFACE_TILE, type SurfaceId } from './types.ts'

const isSurface = (v: unknown): v is SurfaceId => SURFACE_IDS.includes(v as SurfaceId)

/** Say which surface a mesh is made of; `applyThemeToCityGroup` reads it. */
export function markSurface<T extends THREE.Object3D>(object: T, surface: SurfaceId): T {
  object.userData.citySurface = surface
  return object
}

/**
 * Lay a surface over a geometry at its true size, whichever way each face looks: roofs along their fall, walls
 * upright, timber with its grain along the part's longest side. Call it on each part before merging, with the
 * part still in metres and before it is turned. Best on hard-edged parts; round ones turn over at the diagonals.
 */
export function metricUVs<G extends THREE.BufferGeometry>(geometry: G, surface: SurfaceId): G {
  const pos = geometry.getAttribute('position')
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
  const nrm = geometry.getAttribute('normal')
  const tile = SURFACE_TILE[surface]
  const uv = new Float32Array(pos.count * 2)
  let grain = -1
  if (surface === 'timber') {
    geometry.computeBoundingBox()
    const size = geometry.boundingBox!.getSize(new THREE.Vector3())
    grain = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2
  }
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)]
    const n = [nrm.getX(i), nrm.getY(i), nrm.getZ(i)]
    const flat = Math.hypot(n[0], n[2])
    let u: number
    let v: number
    if (grain >= 0) {
      // Which of the three axes the face looks along; the end grain takes whatever is left.
      const [ax, ay, az] = n.map(Math.abs)
      const face = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2
      const up = face === grain ? (grain + 1) % 3 : grain
      u = p[3 - face - up]
      v = p[up]
    } else if (Math.abs(n[1]) > 0.707) {
      // Floors and roofs: V climbs the slope.
      if (flat < 0.02) {
        u = p[0]
        v = -p[2] * Math.sign(n[1])
      } else {
        const dx = n[0] / flat
        const dz = n[2] / flat
        v = (-(p[0] * dx + p[2] * dz) * Math.sign(n[1])) / Math.abs(n[1])
        u = p[0] * dz - p[2] * dx
      }
    } else {
      // Walls: V is up; U runs along the nearer axis, stretched back to true length on a wall at an angle.
      const alongX = Math.abs(n[2]) >= Math.abs(n[0])
      u = alongX ? (p[0] * flat) / n[2] : (-p[2] * flat) / n[0]
      v = p[1] / flat
    }
    uv[i * 2] = u / tile
    uv[i * 2 + 1] = v / tile
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

export interface ApplyOptions {
  /** Which surface a mesh is, where it carries no mark; null leaves it alone. */
  surfaceOf?: (mesh: THREE.Mesh) => SurfaceId | null
  /** Give every themed geometry `metricUVs` first. Leave off for parts that already have them. */
  metricUVs?: boolean
}

export interface ApplyResult {
  /** Meshes that now wear the theme. */
  themed: number
  /** Meshes with no known surface, left as they were. */
  skipped: number
  /** Materials that were taken off and came from no kit: the caller's, to dispose if nothing else wears them. */
  replaced: THREE.Material[]
}

/**
 * Dress everything under `root` in a kit. A mesh's surface comes from `surfaceOf`, else its mark (`markSurface`),
 * else the mark on its material (kit materials carry one, so a themed city can be themed again).
 * Works on plain, instanced, skinned and multi-material meshes; no geometry is rebuilt.
 */
export function applyThemeToCityGroup(root: THREE.Object3D, kit: CityThemeKit, options: ApplyOptions = {}): ApplyResult {
  const replaced = new Set<THREE.Material>()
  const laid = new Set<THREE.BufferGeometry>()
  let themed = 0
  let skipped = 0
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const own = options.surfaceOf?.(mesh) ?? mesh.userData.citySurface
    const vertexColors = mesh.geometry.hasAttribute('color')
    let first: SurfaceId | null = null
    const swap = (old: THREE.Material): THREE.Material => {
      // Of several materials each knows its own surface best.
      const s = Array.isArray(mesh.material) ? (old.userData.citySurface ?? own) : (own ?? old.userData.citySurface)
      if (!isSurface(s)) return old
      first ??= s
      const next = kit.material(s, { vertexColors, doubleSide: old.side === THREE.DoubleSide })
      if (old !== next && old.userData.citySurface === undefined) replaced.add(old)
      return next
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
    if (!first) {
      skipped++
      return
    }
    themed++
    if (options.metricUVs && !laid.has(mesh.geometry)) {
      laid.add(mesh.geometry)
      metricUVs(mesh.geometry, first)
    }
  })
  return { themed, skipped, replaced: [...replaced] }
}
