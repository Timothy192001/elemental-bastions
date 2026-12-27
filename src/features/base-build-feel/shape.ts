// What a ghost is made of: the real building as `architecture.ts` would build it, melted into one mesh that knows where its
// own edges are. Made when a structure is first looked at and kept for the next time.
import * as THREE from 'three'
import { construct } from '../../bases/integration/city-details/architecture.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { Building } from '../../bases/integration/city-details/construction.ts'
import { buildShapes, type BaseCollider, type Shape } from '../../bases/walker/index.ts'

export interface GhostShape {
  /** round the plot's middle */
  geometry: THREE.BufferGeometry
  /** m */
  top: number
  /** what will be solid, round the plot's middle */
  solids: Shape[]
}

/** Two faces that lie flatter to each other than this (the cosine of 35 degrees) are one round surface: no edge. */
const FLAT = 0.82
/** Corners closer together than this are one (m). */
const GRID = 0.002

/** The smallest power of two that is at least twice `n`. */
function tableFor(n: number): Int32Array {
  let size = 16
  while (size < n * 2) size *= 2
  return new Int32Array(size).fill(-1)
}

/**
 * Where the edges of a shape run (`at`: three corners a triangle). For each corner three numbers, one for each side of its
 * triangle: 0 on a side that is an edge, 1 at the corner across from it; 1 all over for a side that is none. A shader draws
 * a line of any width where one of them is small.
 */
export function edgesOf(at: Float32Array): Uint8Array {
  const corners = at.length / 3
  const cell = new Int32Array(at.length)
  for (let i = 0; i < at.length; i++) cell[i] = Math.round(at[i] / GRID)
  const id = new Int32Array(corners)
  const seen = tableFor(corners)
  for (let i = 0; i < corners; i++) {
    const x = cell[i * 3]
    const y = cell[i * 3 + 1]
    const z = cell[i * 3 + 2]
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (seen.length - 1)
    for (;;) {
      const k = seen[h]
      if (k < 0) {
        seen[h] = i
        id[i] = i
        break
      }
      if (cell[k * 3] === x && cell[k * 3 + 1] === y && cell[k * 3 + 2] === z) {
        id[i] = k
        break
      }
      h = (h + 1) & (seen.length - 1)
    }
  }
  const faces = corners / 3
  const face = new Float32Array(faces * 3)
  for (let f = 0; f < faces; f++) {
    const o = f * 9
    const ax = at[o + 3] - at[o]
    const ay = at[o + 4] - at[o + 1]
    const az = at[o + 5] - at[o + 2]
    const bx = at[o + 6] - at[o]
    const by = at[o + 7] - at[o + 1]
    const bz = at[o + 8] - at[o + 2]
    const nx = ay * bz - az * by
    const ny = az * bx - ax * bz
    const nz = ax * by - ay * bx
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    face[f * 3] = nx / l
    face[f * 3 + 1] = ny / l
    face[f * 3 + 2] = nz / l
  }
  // side k of a face lies across from its corner k; each looks for the face on its other side
  const flat = new Uint8Array(corners)
  const sides = tableFor(corners)
  for (let i = 0; i < corners; i++) {
    const f = Math.floor(i / 3)
    const k = i - f * 3
    const p = id[f * 3 + ((k + 1) % 3)]
    const q = id[f * 3 + ((k + 2) % 3)]
    if (p === q) {
      flat[i] = 1
      continue
    }
    const lo = Math.min(p, q)
    const hi = Math.max(p, q)
    let h = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & (sides.length - 1)
    for (;;) {
      const j = sides[h]
      if (j < 0) {
        sides[h] = i
        break
      }
      const g = Math.floor(j / 3)
      const m = j - g * 3
      const r = id[g * 3 + ((m + 1) % 3)]
      const s = id[g * 3 + ((m + 2) % 3)]
      if ((r === lo && s === hi) || (r === hi && s === lo)) {
        if (face[f * 3] * face[g * 3] + face[f * 3 + 1] * face[g * 3 + 1] + face[f * 3 + 2] * face[g * 3 + 2] > FLAT) flat[i] = flat[j] = 1
        break
      }
      h = (h + 1) & (sides.length - 1)
    }
  }
  const out = new Uint8Array(corners * 4)
  for (let i = 0; i < corners; i++) {
    const f = Math.floor(i / 3) * 3
    for (let k = 0; k < 3; k++) out[i * 4 + k] = i - f === k || flat[f + k] ? 255 : 0
  }
  return out
}

const about = (c: BaseCollider, { x, z }: { x: number; z: number }): BaseCollider => c.kind === 'box'
  ? { ...c, minX: c.minX - x, maxX: c.maxX - x, minZ: c.minZ - z, maxZ: c.maxZ - z }
  : { ...c, points: c.points.map((p) => [p[0] - x, p[1] - z] as const) }

/** `b` as it would stand at `at`, in the props' far form: nobody counts the pots of a ghost. */
export function shapeOf(world: CityWorld, at: { x: number; z: number }, b: Building): GhostShape {
  const library = world['library']
  const light = Object.create(library, {
    geometry: { value: (kind: Parameters<typeof library.geometry>[0], variant?: number) => library.geometry(kind, variant, 'far') },
  }) as typeof library
  const made = construct(at, b, world.themeKit, light, false)
  try {
    made.root.updateMatrixWorld(true)
    const parts = made.root.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh)
    let corners = 0
    for (const { geometry: g } of parts) corners += (g.index ?? g.getAttribute('position')).count
    const place = new Float32Array(corners * 3)
    const normal = new Int8Array(corners * 4)
    const p = new THREE.Vector3()
    const turned = new THREE.Matrix3()
    let n = 0
    let top = 0
    for (const { geometry: g, matrixWorld } of parts) {
      const from = g.getAttribute('position')
      const facing = g.getAttribute('normal')
      turned.getNormalMatrix(matrixWorld)
      const { index } = g
      const count = index ? index.count : from.count
      for (let i = 0; i < count; i++, n++) {
        const k = index ? index.getX(i) : i
        p.fromBufferAttribute(from, k).applyMatrix4(matrixWorld)
        place[n * 3] = p.x - at.x
        place[n * 3 + 1] = p.y
        place[n * 3 + 2] = p.z - at.z
        if (p.y > top) top = p.y
        p.fromBufferAttribute(facing, k).applyMatrix3(turned).normalize()
        normal[n * 4] = Math.round(p.x * 127)
        normal[n * 4 + 1] = Math.round(p.y * 127)
        normal[n * 4 + 2] = Math.round(p.z * 127)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(place, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true))
    geometry.setAttribute('aEdge', new THREE.BufferAttribute(edgesOf(place), 4, true))
    return { geometry, top, solids: buildShapes(made.solids.map((c) => about(c, at))) }
  } finally {
    made.dispose()
  }
}
