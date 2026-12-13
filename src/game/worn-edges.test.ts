import assert from 'node:assert/strict'
import { WORN_EDGE, edgeVertices } from './worn-edges.ts'

// a flat 3 x 3 grid of vertices (two triangles per square): the eight outer vertices are on the open border,
// the middle one is not
{
  const pos: number[] = []
  const nor: number[] = []
  for (let z = 0; z < 3; z++)
    for (let x = 0; x < 3; x++) {
      pos.push(x * 0.1, 0, z * 0.1)
      nor.push(0, 1, 0)
    }
  const idx: number[] = []
  for (let z = 0; z < 2; z++)
    for (let x = 0; x < 2; x++) {
      const a = z * 3 + x
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4)
    }
  const e = edgeVertices(idx, pos, nor)
  assert.equal(e[4], 0, 'the middle is not an edge')
  assert.equal([...e].filter((v) => v === 1).length, 8, 'every border vertex is')
}

// a closed box made of split faces (each face its own four vertices and normal): no open border, but every
// corner is a hard seam, so all vertices are edges; a smooth closed shape (a shared-vertex tetrahedron) has none
{
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const faces: [number[], number[]][] = [
    [[0, 0, 1], [-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]],
    [[0, 0, -1], [1, -1, -1, -1, -1, -1, -1, 1, -1, 1, 1, -1]],
    [[1, 0, 0], [1, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1]],
    [[-1, 0, 0], [-1, -1, -1, -1, -1, 1, -1, 1, 1, -1, 1, -1]],
    [[0, 1, 0], [-1, 1, 1, 1, 1, 1, 1, 1, -1, -1, 1, -1]],
    [[0, -1, 0], [-1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1]],
  ]
  for (const [n, p] of faces) {
    const base = pos.length / 3
    for (let k = 0; k < 4; k++) {
      pos.push(p[k * 3] * 0.2, p[k * 3 + 1] * 0.2, p[k * 3 + 2] * 0.2)
      nor.push(...n)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const e = edgeVertices(idx, pos, nor)
  assert.ok([...e].every((v) => v === 1), 'every box corner is a hard edge')

  const tpos = [0, 0, 0, 0.3, 0, 0, 0, 0.3, 0, 0, 0, 0.3]
  const tnor = [-0.577, -0.577, -0.577, 1, 0, 0, 0, 1, 0, 0, 0, 1].map((v) => v)
  const t = edgeVertices([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3], tpos, tnor)
  assert.ok([...t].every((v) => v === 0), 'a closed shape without split vertices has no edges')
}

// no index: every three vertices are a triangle; a lone triangle is all border
assert.ok([...edgeVertices(null, [0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1])].every((v) => v === 1))
assert.ok(WORN_EDGE.lift > 1 && WORN_EDGE.k > 0 && WORN_EDGE.k < 1, 'worn edges are lighter, not white')
console.log('worn-edges tests passed')
