import assert from 'node:assert/strict'
import { cragAt, noise3, sculpt, solidOnly, subdivide, type RoughTri, type Vec3 } from './bending-crag.ts'

// a 2 x 1.4 x 0.6 m block as a closed skin of twelve triangles
const V = (i: number): Vec3 => [i & 1 ? 1 : -1, i & 2 ? 1.4 : 0, i & 4 ? 0.3 : -0.3]
const QUADS = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 4, 6, 2], [1, 3, 7, 5], [2, 6, 7, 3], [0, 1, 5, 4]]
const block = (held: (p: Vec3) => boolean = () => false): RoughTri[] => QUADS.flatMap((q) => [[0, 1, 2], [0, 2, 3]].map((t) => {
  const p = t.map((i) => V(q[i])) as Vec3[]
  return { p, deep: [0, 0, 0], held: p.map(held), fresh: 0, extra: 0 }
}))
const key = (p: Vec3): string => p.map((v) => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4)).join()

/** Every edge is walked once each way: no gap, no double skin. */
function closed(tris: readonly RoughTri[], what: string): void {
  const edges = new Map<string, number>()
  for (const t of tris) for (let i = 0; i < 3; i++) {
    const a = key(t.p[i]), b = key(t.p[(i + 1) % 3])
    edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1)
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split('|')
    assert.ok(n === 1 && edges.get(`${b}|${a}`) === 1, `${what}: open at ${e}`)
  }
}

closed(block(), 'the block')
const fine = subdivide(block(), 0.34)
closed(fine, 'finer')
assert.ok(fine.length > 100 && fine.length < 900, `${fine.length} triangles`)
for (const t of fine) for (let i = 0; i < 3; i++) assert.ok(Math.hypot(...t.p[i].map((v, k) => v - t.p[(i + 1) % 3][k])) <= 0.34 + 1e-9)

const crag = { edge: 0.34, depth: 0.12, ledge: 2.4, seed: 5 }
const stone = sculpt(block(), crag)
closed(stone, 'carved')
let far = 0
for (const t of stone) {
  for (let i = 0; i < 3; i++) {
    const [x, y, z] = t.p[i]
    far = Math.max(far, Math.abs(z) - 0.3)
    assert.ok(Math.abs(x) < 1 + crag.depth && y > -crag.depth && y < 1.4 + crag.depth)
    assert.ok(t.deep[i] >= 0 && t.deep[i] <= 1)
  }
}
assert.ok(far > 0.005, 'it stands out in places')
assert.ok(new Set(stone.flatMap((t) => t.p.map((p) => p[2].toFixed(2)))).size > 12, 'no flat side left')
// the same stone every time
assert.deepEqual(sculpt(block(), crag), stone)

// what is held stays: the side two halves share still fits
for (const t of sculpt(block((p) => p[0] > 0.99), crag)) t.held.forEach((h, i) => h && assert.ok(Math.abs(t.p[i][0] - 1) < 1e-9))

for (let i = 0; i < 400; i++) {
  const p: Vec3 = [Math.sin(i) * 3, i * 0.013, Math.cos(i * 1.7) * 3]
  assert.ok(noise3(...p, 3) >= 0 && noise3(...p, 3) <= 1)
  assert.ok(cragAt(p, crag) >= 0 && cragAt(p, crag) <= 1)
}

// slivers go, everything else stays as it was
const s = { pos: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 2, 0, 0], rock: Array.from({ length: 18 }, (_, i) => i), turf: [1, 2, 3, 4, 5, 6] }
assert.deepEqual(solidOnly(s), { pos: s.pos.slice(0, 9), rock: s.rock.slice(0, 9), turf: [1, 2, 3] })
console.log('bending-crag tests passed')
