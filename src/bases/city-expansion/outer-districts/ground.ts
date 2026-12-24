// Turns a plan's ground patches into one mesh with no two faces lying in the same place: the patches are cut along each
// other's edges, the last one wins each piece, and wherever the level changes a wall is drawn between.
import type { Rect } from '../../layout/index.ts'
import { Shape, type V3 } from './shape.ts'
import type { DistrictTheme } from './theme.ts'
import type { GroundPatch, WaterFall } from './types.ts'

/** How far a district's edge reaches below its own ground. */
export const SKIRT = 0.4

export interface GroundPiece extends Rect {
  patch: GroundPatch
}

const NOTHING = -1
const HOLE = -2

/** The visible pieces, run together along x where they can be. `holes` are left out whole. */
export function cutGround(patches: readonly GroundPatch[], holes: readonly Rect[] = []): { pieces: GroundPiece[]; edges: { from: V3; to: V3; low: number; high: number }[] } {
  const all: Rect[] = [...patches, ...holes]
  const cut = (v: number[]): number[] => v.sort((a, b) => a - b).filter((x, i, l) => i === 0 || x - l[i - 1] > 1e-4)
  const xs = cut(all.flatMap((r) => [r.minX, r.maxX]))
  const zs = cut(all.flatMap((r) => [r.minZ, r.maxZ]))
  const nx = xs.length - 1
  const nz = zs.length - 1
  const cell = new Int32Array(Math.max(0, nx * nz)).fill(NOTHING)
  const fill = (r: Rect, v: number): void => {
    for (let j = 0; j < nz; j++) {
      const cz = (zs[j] + zs[j + 1]) / 2
      if (cz < r.minZ || cz > r.maxZ) continue
      for (let i = 0; i < nx; i++) {
        const cx = (xs[i] + xs[i + 1]) / 2
        if (cx > r.minX && cx < r.maxX) cell[j * nx + i] = v
      }
    }
  }
  patches.forEach(fill)
  for (const h of holes) fill(h, HOLE)
  const at = (i: number, j: number): number => (i < 0 || j < 0 || i >= nx || j >= nz ? NOTHING : cell[j * nx + i])
  // A hole is another district's own ground: level with this one as far as edges go.
  const level = (c: number, other: number): number => (c === HOLE ? (other >= 0 ? patches[other].y : 0) : c === NOTHING ? -SKIRT : patches[c].y)

  const pieces: GroundPiece[] = []
  const edges: { from: V3; to: V3; low: number; high: number }[] = []
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; ) {
      const c = at(i, j)
      let k = i + 1
      while (k < nx && at(k, j) === c) k++
      if (c >= 0) pieces.push({ minX: xs[i], maxX: xs[k], minZ: zs[j], maxZ: zs[j + 1], patch: patches[c] })
      i = k
    }
  }
  /** `from` to `to` runs so that the lower side is on the right-hand side seen from above, which is where the wall looks. */
  const edge = (a: number, b: number, from: V3, to: V3): void => {
    const ya = level(a, b)
    const yb = level(b, a)
    if (ya - yb > 0.005) edges.push({ from, to, low: yb, high: ya })
    else if (yb - ya > 0.005) edges.push({ from: to, to: from, low: ya, high: yb })
  }
  const run = (n: number, pair: (k: number) => [number, number], emit: (a: number, b: number, k0: number, k1: number) => void): void => {
    for (let k = 0; k < n; ) {
      const [a, b] = pair(k)
      let e = k + 1
      while (e < n && pair(e)[0] === a && pair(e)[1] === b) e++
      if (a !== b) emit(a, b, k, e)
      k = e
    }
  }
  for (let j = 0; j <= nz; j++) run(nx, (i) => [at(i, j - 1), at(i, j)], (a, b, k0, k1) => edge(a, b, [xs[k0], 0, zs[j]], [xs[k1], 0, zs[j]]))
  for (let i = 0; i <= nx; i++) run(nz, (j) => [at(i - 1, j), at(i, j)], (a, b, k0, k1) => edge(a, b, [xs[i], 0, zs[k1]], [xs[i], 0, zs[k0]]))
  return { pieces, edges }
}

/** The ground and the water of a plan, two shapes. */
export function drawGround(theme: Readonly<DistrictTheme>, patches: readonly GroundPatch[], falls: readonly WaterFall[], holes: readonly Rect[] = []): { ground: Shape; fluid: Shape } {
  const ground = new Shape()
  const fluid = new Shape()
  const { pieces, edges } = cutGround(patches, holes)
  for (const { minX, maxX, minZ, maxZ, patch } of pieces) {
    const y = patch.y
    const top: V3[] = [[minX, y, maxZ], [maxX, y, maxZ], [maxX, y, minZ], [minX, y, minZ]]
    if (patch.surface === 'fluid') fluid.face(top, 'ember')
    else ground.face(top, patch.surface)
  }
  for (const { from, to, low, high } of edges) {
    const name = high - low > 1 ? theme.terraceWall : 'trim'
    const mid = Math.min(high, low + 1.4)
    const strip = (a: number, b: number): void => {
      if (b - a > 0.004) ground.face([[from[0], a, from[2]], [to[0], a, to[2]], [to[0], b, to[2]], [from[0], b, from[2]]], name)
    }
    strip(low, mid)
    strip(mid, high)
  }
  for (const f of falls) {
    // A sheet that leans out a little as it drops, back and front.
    const a = f.width / 2
    const n = 5
    const at = (k: number): [number, number] => [f.z + Math.sqrt(k) * 0.42, f.top + (f.bottom - f.top) * k]
    for (let i = 0; i < n; i++) {
      const [z0, y0] = at(i / n)
      const [z1, y1] = at((i + 1) / n)
      const q: V3[] = [[f.x - a, y1, z1], [f.x + a, y1, z1], [f.x + a, y0, z0], [f.x - a, y0, z0]]
      // Broken water is paler than still water.
      fluid.face(q, 'ember', { shade: 5 })
      fluid.face([q[1], q[0], q[3], q[2]], 'ember', { shade: 4 })
    }
  }
  return { ground, fluid }
}
