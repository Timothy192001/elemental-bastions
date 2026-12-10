/**
 * Pure rules for drawing the ground in chunks with levels of detail (Fortress Siege 10.15, Tim: "really, really
 * big, but still good graphics"). The ground is cut into square chunks; each is drawn at the cell size its
 * distance from the camera asks for: 2 m cells near you (the cell `surfaceAt` assumes, so marks and decals lie
 * right), coarser further off. Levels change with a little hysteresis so a chunk on a boundary does not flicker,
 * and skirts (a lip hanging under each chunk's edge) hide the cracks between neighbours at different levels.
 * No three.js here: `ground-chunks.ts` builds the meshes.
 */

export const GROUND_LOD = {
  /** chunk side (m); a multiple of every cell size below so the cells line up across chunks */
  chunk: 128,
  /** cell size (m) per level, finest first; level 0 must be terrain.ts GROUND_CELL */
  cells: [2, 4, 8, 16, 32],
  /** a chunk whose nearest point is under far[i] metres from the camera wants level i; past the last, the coarsest */
  far: [150, 300, 560, 1000],
  /** metres past a boundary before a chunk goes coarser again */
  back: 16,
  /** levels from this one up are built for every chunk at load and never freed (cheap: 289 vertices a chunk at most) */
  keep: 2,
  /** maps up to this half size (m) are drawn at level 0 everywhere, never switching: the small maps look as they did */
  smallHalf: 300,
  /** level geometries built per frame while playing (touch / other); the nearest chunks first */
  builds: { touch: 1, desktop: 2 },
  /** how far below its edge a chunk's skirt hangs: this many cells, plus `skirtAdd` metres */
  skirtCells: 1.5,
  skirtAdd: 1.5,
} as const

export interface ChunkSpot {
  /** index in the chunk list */
  i: number
  x0: number
  z0: number
  x1: number
  z1: number
}

/** The chunks covering the square ground from -half to +half; the last row / column may be narrower. */
export function chunkGrid(half: number, size: number = GROUND_LOD.chunk): ChunkSpot[] {
  const edges: number[] = []
  for (let v = -half; v < half - 1e-6; v += size) edges.push(v)
  edges.push(half)
  const out: ChunkSpot[] = []
  for (let zi = 0; zi < edges.length - 1; zi++) {
    for (let xi = 0; xi < edges.length - 1; xi++) {
      out.push({ i: out.length, x0: edges[xi], z0: edges[zi], x1: edges[xi + 1], z1: edges[zi + 1] })
    }
  }
  return out
}

/** Distance (m, on the ground plane) from (x, z) to the nearest point of a chunk; 0 inside it. */
export function chunkDistance(c: ChunkSpot, x: number, z: number): number {
  const dx = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0
  const dz = z < c.z0 ? c.z0 - z : z > c.z1 ? z - c.z1 : 0
  return Math.hypot(dx, dz)
}

/** The level a chunk at distance d wants, given the level it has now (-1 = none yet: no hysteresis). */
export function pickLevel(d: number, current: number, far: readonly number[] = GROUND_LOD.far, back: number = GROUND_LOD.back): number {
  let want = far.length
  for (let i = 0; i < far.length; i++) {
    if (d < far[i]) {
      want = i
      break
    }
  }
  // going coarser: only once well past the boundary of the current level
  if (current >= 0 && want > current && d < far[current] + back) return current
  return want
}

/** Grid lines along one side of a chunk at a cell size: from a to b, every `cell`, the end always included. */
export function cellLines(a: number, b: number, cell: number): number[] {
  const out: number[] = []
  for (let v = a; v < b - 1e-6; v += cell) out.push(v)
  out.push(b)
  return out
}

/** How far a chunk's skirt hangs below its edge at a level's cell size. */
export function skirtDepth(cell: number): number {
  return cell * GROUND_LOD.skirtCells + GROUND_LOD.skirtAdd
}

/** Whether a map of this half size uses levels at all. */
export function usesLevels(half: number): boolean {
  return half > GROUND_LOD.smallHalf
}

/**
 * Triangles the ground would draw with the camera at (x, z), every chunk at the level it wants (not counting
 * view culling): the budget check in the tests.
 */
export function groundTriangles(half: number, x: number, z: number): number {
  let n = 0
  for (const c of chunkGrid(half)) {
    const lv = usesLevels(half) ? pickLevel(chunkDistance(c, x, z), -1) : 0
    const cell = GROUND_LOD.cells[lv]
    const nx = cellLines(c.x0, c.x1, cell).length - 1
    const nz = cellLines(c.z0, c.z1, cell).length - 1
    n += nx * nz * 2 + (nx + nz) * 2 * 4 // the cells, and the skirt both ways round
  }
  return n
}
