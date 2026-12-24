// Makes the two lighter levels of a kit piece that comes with only its full one.
import { BufferAttribute, BufferGeometry, type Material } from 'three'
import { clusterSimplify } from '../../../game/lod.ts'
import { KIND_RULES, LOD_TUNING, type CityLodKind } from './config.ts'

export interface CityPart {
  geometry: BufferGeometry
  material: Material | Material[]
  /** For its shadow, when the material moves or cuts the shape. */
  depth?: Material
}

/** The parts drawn at each level; null draws nothing there. */
export type CityShapes = readonly [readonly CityPart[], readonly CityPart[] | null, readonly CityPart[] | null]

export const trianglesOf = (g: BufferGeometry): number => {
  const n = g.index?.count ?? g.attributes.position?.count ?? 0
  return Math.floor(Math.max(0, Math.min(n - g.drawRange.start, g.drawRange.count)) / 3)
}

/** Metres an edge may move without being seen at `distance`. */
export const errorAt = (distance: number): number => (LOD_TUNING.errorPx * distance * 2 * Math.tan(Math.PI / 6)) / LOD_TUNING.errorLines

/**
 * A number for each vertex: the sheet of texture it belongs to. Vertices joined by triangles share one; where the texture
 * jumps they do not. Kept apart, a wall's stones are never smeared across a seam (tiled textures have seams everywhere).
 */
export function textureSheets(positions: Float32Array, uvs: Float32Array | undefined, index: ArrayLike<number>): Int32Array {
  const n = positions.length / 3
  const parent = Int32Array.from({ length: n }, (_, i) => i)
  const top = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const join = (a: number, b: number): void => { parent[top(a)] = top(b) }
  // Corners split only for their normal (or a mesh with no triangle list at all) lie on one sheet still.
  const known = new Map<string, number>()
  for (let i = 0; i < n; i++) {
    const uv = uvs ? `${Math.round(uvs[i * 2] * 1e3)},${Math.round(uvs[i * 2 + 1] * 1e3)}` : ''
    const key = `${Math.round(positions[i * 3] * 1e3)},${Math.round(positions[i * 3 + 1] * 1e3)},${Math.round(positions[i * 3 + 2] * 1e3)}|${uv}`
    const other = known.get(key)
    if (other === undefined) known.set(key, i)
    else join(i, other)
  }
  for (let t = 0; t < index.length; t += 3) {
    join(index[t], index[t + 1])
    join(index[t], index[t + 2])
  }
  return parent.map((_, i) => top(i))
}

/**
 * The same shape with small detail closed up: every corner moves less than `cell` metres and keeps its own normal,
 * texture place and colour, so the material looks the same. It borrows the vertices of `source`; only the triangle list
 * is new. Null when it saves too little.
 */
export function lighterGeometry(source: BufferGeometry, cell: number): BufferGeometry | null {
  const at = source.attributes.position
  if (!at || source.groups.length > 1 || Object.keys(source.morphAttributes).length > 0) return null
  const flat = (a: BufferGeometry['attributes'][string] | undefined, size: number): Float32Array | undefined => {
    if (!a) return undefined
    const out = new Float32Array(a.count * size)
    for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = a.getComponent(i, c)
    return out
  }
  const index = source.index ? Array.from(source.index.array) : Array.from({ length: at.count }, (_, i) => i)
  const positions = flat(at, 3)!
  const uvs = flat(source.attributes.uv, 2)
  const kept = clusterSimplify({ positions, index, normals: flat(source.attributes.normal, 3), uvs, groups: textureSheets(positions, uvs, index) }, cell)
  if (kept.length === 0 || kept.length > index.length * LOD_TUNING.worthwhile) return null
  const g = new BufferGeometry()
  for (const [name, a] of Object.entries(source.attributes)) g.setAttribute(name, a)
  g.setIndex(new BufferAttribute(at.count > 65535 ? kept : Uint16Array.from(kept), 1))
  g.boundingSphere = source.boundingSphere?.clone() ?? null
  g.name = source.name ? `${source.name}-light` : 'city-light'
  return g
}

/** Three levels from one. `scale`: how much larger than drawn the copies stand. `made` lists the geometries to dispose. */
export function makeCityLevels(parts: readonly CityPart[], kind: CityLodKind, scale = 1): { shapes: CityShapes; made: BufferGeometry[] } {
  const made: BufferGeometry[] = []
  const reach = KIND_RULES[kind].reach
  const lighter = (from: readonly CityPart[], distance: number): readonly CityPart[] => {
    let changed = false
    const next = from.map((p) => {
      const g = lighterGeometry(p.geometry, errorAt(distance) / Math.max(0.01, scale))
      if (!g) return p
      made.push(g)
      changed = true
      return { ...p, geometry: g }
    })
    return changed ? next : from
  }
  const mid = lighter(parts, reach[0])
  return { shapes: [parts, mid, lighter(mid, reach[1])], made }
}

/** Frees a made level. Its vertices are the source's, so they are let go of first: disposing them would break the source. */
export function releaseLight(g: BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) g.deleteAttribute(name)
  g.dispose()
}
