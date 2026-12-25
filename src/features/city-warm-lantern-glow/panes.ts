// The city's own windows: the houses' glass, each pane where it really sits in its recess and only where somebody is at
// home, and the dark recesses round the towers of the upper wards.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { DARK_CELL, LANTERN_CELL } from '../../bases/city-details/modular-buildings/surfaces.ts'

export interface Pane {
  /** Its outline in the district's frame, x y z after each other: a fan round the first corner. */
  corners: number[]
  /** Each corner on the glass, -1..1 across and up. */
  across: number[]
  middle: THREE.Vector3
  normal: THREE.Vector3
  /** Half of the glass's width and height (m). */
  half: { w: number; h: number }
  /** A house's: far off it is drawn plainer, with its glass before the wall instead of in it. */
  house: boolean
}

/** The panes of one building shape: a run of triangles that share their first corner. */
function shapePanes(g: THREE.BufferGeometry): { corners: number[]; cell: number }[] {
  const { index } = g
  const uv = g.getAttribute('uv')
  if (!index || !uv) return []
  const out: { corners: number[]; cell: number }[] = []
  for (let i = 0; i + 2 < index.count;) {
    const first = index.getX(i)
    const corners = [first, index.getX(i + 1)]
    while (i + 2 < index.count && index.getX(i) === first && index.getX(i + 1) === corners.at(-1)) {
      corners.push(index.getX(i + 2))
      i += 3
    }
    if (corners.length < 3) {
      i += 3
      continue
    }
    let u = 0
    let v = 0
    for (const c of corners) {
      u += uv.getX(c) / corners.length
      v += uv.getY(c) / corners.length
    }
    out.push({ corners, cell: Math.floor(u * 4) + 4 * Math.floor(v * 2) })
  }
  return out
}

/** Every pane with somebody behind it. `houses`: the district as it was built, before it drew anything plainer for being
 *  far away (then every building is in its first, finest mesh). */
export function findPanes(houses: THREE.Object3D): Pane[] {
  const panes: Pane[] = []
  const place = new THREE.Matrix4()
  const p = new THREE.Vector3()
  for (const m of houses.children) {
    if (!(m instanceof THREE.InstancedMesh) || !m.name.endsWith(':glow') || !m.visible) continue
    const g = m.geometry as THREE.BufferGeometry
    const at = g.getAttribute('position')
    const facing = g.getAttribute('normal')
    const shapes = shapePanes(g).filter((s) => s.cell !== LANTERN_CELL && s.cell !== DARK_CELL)
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, place)
      for (const { corners } of shapes) {
        const normal = new THREE.Vector3().fromBufferAttribute(facing, corners[0]).transformDirection(place)
        const box = new THREE.Box3()
        const around: number[] = []
        for (const c of corners) {
          p.fromBufferAttribute(at, c).applyMatrix4(place)
          box.expandByPoint(p)
          around.push(p.x, p.y, p.z)
        }
        const middle = box.getCenter(new THREE.Vector3())
        const side = new THREE.Vector3(normal.z, 0, -normal.x).normalize()
        const h = (box.max.y - box.min.y) / 2
        let w = 0
        for (let k = 0; k < around.length; k += 3) w = Math.max(w, Math.abs((around[k] - middle.x) * side.x + (around[k + 2] - middle.z) * side.z))
        if (h < 0.1 || w < 0.05 || Math.abs(normal.y) > 0.3) continue
        const across: number[] = []
        for (let k = 0; k < around.length; k += 3) across.push(((around[k] - middle.x) * side.x + (around[k + 2] - middle.z) * side.z) / w, (around[k + 1] - middle.y) / h)
        panes.push({ corners: around, across, middle, normal, half: { w, h }, house: true })
      }
    }
  }
  return panes
}

/** The upper wards' towers: x, z, radius and height, as `highCity` in `integration/city-details/architecture.ts` builds
 *  them (the test looks whether they are still there). */
export const TOWERS: readonly (readonly [x: number, z: number, r: number, h: number])[] = [
  ...[-1, 1].flatMap((s) => [
    ...[-4, -2, 0, 2, 4].map((i) => [s * 53, i * 12, 5, i ? 19 : 24] as const),
    [35 * s, -49, 5, 20] as const, [20 * s, -58, 5.7, 21] as const, [10 * s, -54, 4.3, 26] as const,
  ]),
  [0, -73, 8.8, 32],
]
/** Of a tower's twelve recesses: how many of those that look into the city are lit. */
const AT_HOME = 0.6

/** Lit windows high in the towers. Behind the metal bar down the middle of each recess, which they leave dark. */
export function towerPanes(seed: number): Pane[] {
  const rnd = makeRng(seed * 911 + 29)
  const panes: Pane[] = []
  for (const [x, z, r, h] of TOWERS) {
    for (let i = 0; i < 12; i++) {
      const lit = rnd() < AT_HOME
      const a = ((i + 0.5) * Math.PI) / 6
      const normal = new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
      // (nobody ever sees the side that looks away)
      if (!lit || normal.x * x + normal.z * (z - 10) > 0) continue
      const out = r * 0.97 + 0.15
      const half = { w: r * 0.13 - 0.14, h: 1.25 }
      const middle = new THREE.Vector3(x + normal.x * out, h + 2.15, z + normal.z * out)
      const corners: number[] = []
      const across: number[] = []
      // cut at the shoulders
      for (const [u, v] of [[-1, -1], [1, -1], [1, 0.72], [0.45, 1], [-0.45, 1], [-1, 0.72]]) {
        corners.push(middle.x + normal.z * u * half.w, middle.y + v * half.h, middle.z - normal.x * u * half.w)
        across.push(u, v)
      }
      panes.push({ corners, across, middle, normal, half, house: false })
    }
  }
  return panes
}
