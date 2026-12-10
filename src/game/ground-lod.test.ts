import assert from 'node:assert/strict'
import { GROUND_LOD, cellLines, chunkDistance, chunkGrid, groundTriangles, pickLevel, skirtDepth, usesLevels } from './ground-lod.ts'
import { GROUND_CELL } from './terrain.ts'

// level 0 is the cell surfaceAt assumes; every cell divides the chunk, so the grids line up across chunks
assert.equal(GROUND_LOD.cells[0], GROUND_CELL)
for (const c of GROUND_LOD.cells) assert.equal(GROUND_LOD.chunk % c, 0)
assert.equal(GROUND_LOD.far.length, GROUND_LOD.cells.length - 1)
for (let i = 1; i < GROUND_LOD.far.length; i++) assert.ok(GROUND_LOD.far[i] > GROUND_LOD.far[i - 1])

// the chunks tile the square exactly: no gaps, no overlaps, every edge on the 2 m grid
for (const half of [152, 180, 250, 800]) {
  const g = chunkGrid(half)
  let area = 0
  for (const c of g) {
    assert.ok(c.x1 > c.x0 && c.z1 > c.z0)
    assert.ok(c.x1 - c.x0 <= GROUND_LOD.chunk + 1e-9)
    area += (c.x1 - c.x0) * (c.z1 - c.z0)
    for (const v of [c.x0, c.x1, c.z0, c.z1]) assert.ok(Math.abs(((v + half) / GROUND_CELL) - Math.round((v + half) / GROUND_CELL)) < 1e-9)
  }
  assert.ok(Math.abs(area - 4 * half * half) < 1e-6, `area ${half}`)
  assert.equal(g[0].x0, -half)
  assert.equal(g[g.length - 1].x1, half)
}
assert.equal(chunkGrid(800).length, 13 * 13)

// distance: 0 inside, straight and corner distances outside
const c = { i: 0, x0: 0, z0: 0, x1: 128, z1: 128 }
assert.equal(chunkDistance(c, 10, 10), 0)
assert.equal(chunkDistance(c, -30, 64), 30)
assert.equal(chunkDistance(c, 128 + 3, 128 + 4), 5)

// levels by distance, with hysteresis only on the way out
assert.equal(pickLevel(0, -1), 0)
assert.equal(pickLevel(149, -1), 0)
assert.equal(pickLevel(151, -1), 1)
assert.equal(pickLevel(5000, -1), GROUND_LOD.cells.length - 1)
assert.equal(pickLevel(155, 0), 0, 'stays fine just past the boundary')
assert.equal(pickLevel(150 + GROUND_LOD.back + 1, 0), 1)
assert.equal(pickLevel(100, 3), 0, 'gets finer at once')
// a chunk never jumps a level on a tiny move
for (let d = 0; d < 1200; d += 3) {
  const a = pickLevel(d, -1)
  const b = pickLevel(d + 3, -1)
  assert.ok(b - a <= 1)
}

// cell lines: the ends are kept; a narrow last chunk still ends on its edge
assert.deepEqual(cellLines(0, 8, 2), [0, 2, 4, 6, 8])
assert.deepEqual(cellLines(0, 20, 8), [0, 8, 16, 20])
assert.deepEqual(cellLines(384 - 250, 250, 32), [134, 166, 198, 230, 250])

// skirts hang deeper for coarser cells
assert.ok(skirtDepth(32) > skirtDepth(2))

// small maps keep one level (they look as before); big ones use levels
assert.ok(!usesLevels(250) && !usesLevels(180) && !usesLevels(152))
assert.ok(usesLevels(800))

// the budget: a 1.6 km map draws far fewer ground triangles than at 2 m everywhere, wherever you stand
const full = (1600 / 2) ** 2 * 2
for (const [x, z] of [[0, -760], [0, 0], [150, 186], [-700, 700]]) {
  const n = groundTriangles(800, x, z)
  assert.ok(n < 200_000, `${n} at ${x},${z}`)
  assert.ok(n < full / 4)
}
// today's citadel (half 250) is unchanged: every chunk at 2 m
assert.equal(groundTriangles(250, 0, 0) - chunkGrid(250).reduce((s, q) => s + (((q.x1 - q.x0) / 2) + ((q.z1 - q.z0) / 2)) * 8, 0), 250 * 250 * 2)

console.log('ground-lod tests passed')
