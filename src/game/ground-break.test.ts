// The pure parts of the Earth / Stone / Water / Ice look: the broken ground's picture, and which
// devices see through water (water-grab.ts asks for a renderer only when something is drawn).
import assert from 'node:assert/strict'
import { FRACTURE, fractureLines, fractureMap } from './fracture-map.ts'

const N = 96
const map = fractureMap(N)
assert.equal(map.length, N * 2 * N * 4, 'two pictures side by side')
const px = (kind: number, x: number, y: number, c: number): number => map[(Math.floor(((y + 1) / 2) * N) * N * 2 + Math.floor(((x + 1) / 2) * N) + kind * N) * 4 + c]

for (const kind of [0, 1] as const) {
  assert.deepEqual(fractureLines(kind, 5), fractureLines(kind, 5), 'the same seed breaks the ground the same way')
  // it starts in the middle, wide open, before anything else
  assert.ok(px(kind, 0, 0, 0) > 180, `the middle of picture ${kind} is split`)
  assert.ok(px(kind, 0, 0, 1) < 40, `the split of picture ${kind} starts in its middle`)
  // nothing touches the edge (a decal would show its square)
  for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * 2 - 1
    for (const [x, y] of [[u, -0.999], [u, 0.999], [-0.999, u], [0.999, u]]) {
      assert.ok(px(kind, x, y, 0) < 26 && px(kind, x, y, 3) < 26, `picture ${kind} is clear at its edge`)
    }
  }
  let split = 0, late = 0, early = 0
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const o = (j * N * 2 + i + kind * N) * 4
      if (map[o] < 90) continue
      split++
      const r = Math.hypot(((i + 0.5) / N) * 2 - 1, ((j + 0.5) / N) * 2 - 1)
      if (r > 0.6 && map[o + 1] < 60) early++
      if (r < 0.12 && map[o + 1] > 120) late++
    }
  }
  const part = split / (N * N)
  assert.ok(part > 0.02 && part < 0.4, `picture ${kind}: cracks, not a hole (${part.toFixed(3)})`)
  assert.equal(early, 0, 'the tips open last')
  assert.equal(late, 0, 'the middle opens first')
}
// the split runs along its own length: longer up the picture than across it
const long = fractureLines(0, 61)
const reach = (k: 'ax' | 'ay'): number => Math.max(...long.map((s) => Math.abs(s[k])))
assert.ok(reach('ay') > 0.6 && reach('ay') < 1.05, `the split is long (${reach('ay').toFixed(2)})`)
assert.ok(fractureLines(1, 73).length > FRACTURE.spokes * 7, 'a star has its spokes, their forks and its rings')

console.log('ground-break tests passed')
