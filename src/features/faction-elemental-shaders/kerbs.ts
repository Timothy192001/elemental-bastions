// The rims' shapes as plain numbers: one profile led round a rectangle or a circle, with a bed inside. Pure.
import type { Point } from '../../bases/layout/index.ts'
import { BASIN, KERB, TROUGH } from './looks.ts'

export type PieceKind = 'trough' | 'basin'
export interface Piece { kind: PieceKind; x: number; z: number; yaw: number }

export interface KerbArrays { position: number[]; normal: number[]; brim: number[]; index: number[] }

/** Metres from the liquid's edge outward, height, and how near the liquid that is (1..0). */
const PROFILE: readonly (readonly [out: number, y: number, brim: number])[] = [
  [0, KERB.bed, 1],
  [0, KERB.height - KERB.bevel, 0.9],
  [KERB.bevel, KERB.height, 0.7],
  [KERB.width - KERB.bevel, KERB.height, 0.15],
  [KERB.width, KERB.height - KERB.bevel, 0.05],
  [KERB.width, KERB.thick, 0],
  [KERB.width + KERB.slab, KERB.thick, 0],
  [KERB.width + KERB.slab, 0, 0],
]

/** The outline `out` metres outside the liquid's edge, about the piece's middle; it runs the same way for every `out`. */
function outline(kind: PieceKind, out: number): Point[] {
  if (kind === 'basin') {
    const r = BASIN.radius + out
    return Array.from({ length: BASIN.sides }, (_, i) => ({ x: Math.sin((i / BASIN.sides) * Math.PI * 2) * r, z: Math.cos((i / BASIN.sides) * Math.PI * 2) * r }))
  }
  const [x, z] = [TROUGH.width / 2 + out, TROUGH.length / 2 + out]
  return [{ x: -x, z }, { x, z }, { x, z: -z }, { x: -x, z: -z }]
}

/** A piece's rim and bed, added to `all` where the piece stands: any number of them are one mesh. */
export function appendKerb(all: KerbArrays, p: Piece): void {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)]
  const add = (x: number, y: number, z: number, nx: number, ny: number, nz: number, brim: number): number => {
    all.position.push(c * x + s * z + p.x, y, c * z - s * x + p.z)
    all.normal.push(c * nx + s * nz, ny, c * nz - s * nx)
    all.brim.push(brim)
    return all.brim.length - 1
  }
  const round = p.kind === 'basin'
  const rings = PROFILE.map(([out]) => outline(p.kind, out))
  const n = rings[0].length
  for (let k = 0; k + 1 < PROFILE.length; k++) {
    const [o0, y0, b0] = PROFILE[k]
    const [o1, y1, b1] = PROFILE[k + 1]
    const run = Math.hypot(o1 - o0, y1 - y0)
    // (up along the inside, over the brim, down along the outside: the way out is on the profile's left)
    const [side, up] = [-(y1 - y0) / run, (o1 - o0) / run]
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const facing = (at: number): [number, number] => {
        const a = round ? (at / n) * Math.PI * 2 : (i * Math.PI) / 2
        return [Math.sin(a), Math.cos(a)]
      }
      const [f, g] = [facing(i), facing(i + 1)]
      const corner = (q: Point, y: number, [x, z]: [number, number], b: number): number => add(q.x, y, q.z, x * side, up, z * side, b)
      const a0 = corner(rings[k][i], y0, f, b0)
      const a1 = corner(rings[k][j], y0, g, b0)
      const c0 = corner(rings[k + 1][i], y1, f, b1)
      const c1 = corner(rings[k + 1][j], y1, g, b1)
      all.index.push(a0, c0, c1, a0, c1, a1)
    }
  }
  const middle = add(0, KERB.bed, 0, 0, 1, 0, 1)
  const edge = rings[0].map((q) => add(q.x, KERB.bed, q.z, 0, 1, 0, 1))
  edge.forEach((a, i) => all.index.push(middle, a, edge[(i + 1) % n]))
}

/** The ground a piece takes. `out`: metres outside the liquid's edge; left out, the rim's own foot, which is solid. */
export function footOf(p: Piece, out: number = KERB.width): Point[] {
  const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)]
  const ring = outline(p.kind, out)
  // (every fifth corner of forty: eight are enough to walk round, and lie outside it)
  const grown = p.kind === 'basin' ? ring.filter((_, i) => i % 5 === 0).map((q) => ({ x: q.x / Math.cos(Math.PI / 8), z: q.z / Math.cos(Math.PI / 8) })) : ring
  return grown.map((q) => ({ x: c * q.x + s * q.z + p.x, z: c * q.z - s * q.x + p.z }))
}
