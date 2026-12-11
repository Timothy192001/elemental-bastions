import assert from 'node:assert/strict'
import { CROWD, LOD_FADE, clusterSimplify, ditherAt, pickLod, simplifyTo, sphereSeen, stepFade, wantsCrowd } from './lod.ts'

// A grid of n x n quads in the xz plane (1 m square), all facing up.
function grid(n: number) {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      positions.push(i / n, 0, j / n)
      normals.push(0, 1, 0)
      uvs.push(i / n, j / n)
    }
  const index: number[] = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1
      index.push(a, c, b, b, c, d)
    }
  return { positions, normals, uvs, index }
}

const g = grid(40) // 3,200 triangles
// a tiny cube changes nothing
assert.equal(clusterSimplify(g, 0.001).length, g.index.length)
// bigger cubes, fewer triangles, never more
let last = Infinity
for (const cell of [0.03, 0.06, 0.12, 0.25]) {
  const n = clusterSimplify(g, cell).length / 3
  assert.ok(n <= last, `monotone at ${cell}`)
  assert.ok(n > 0, 'something left')
  last = n
}
// every index points at a real vertex, and no triangle is degenerate
const idx = clusterSimplify(g, 0.1)
for (let t = 0; t < idx.length; t += 3) {
  assert.ok(idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2])
  for (let k = 0; k < 3; k++) assert.ok(idx[t + k] < g.positions.length / 3)
}

// the two faces of a thin plate stay apart (normals face opposite ways)
{
  const p = grid(10)
  const n = p.positions.length / 3
  const both = {
    positions: [...p.positions, ...p.positions.map((v, i) => (i % 3 === 1 ? v + 0.001 : v))],
    normals: [...p.normals, ...p.normals.map((v) => -v)],
    index: [...p.index, ...p.index.map((v) => v + n)],
  }
  const out = clusterSimplify(both, 0.25)
  const usesTop = [...out].some((v) => v < n)
  const usesBottom = [...out].some((v) => v >= n)
  assert.ok(usesTop && usesBottom, 'both faces kept')
}

// vertices of different groups (bones) never share a cluster: with one huge cube everything collapses,
// unless the vertices follow three different bones (three clusters can still make triangles)
{
  const p = grid(10)
  const flat = { positions: p.positions, index: p.index }
  assert.equal(clusterSimplify(flat, 5).length, 0)
  const n = p.positions.length / 3
  const groups = Array.from({ length: n }, (_, i) => ((i % 11) + 2 * Math.floor(i / 11)) % 3) // corners of each triangle differ
  assert.ok(clusterSimplify({ ...flat, groups }, 5).length > 0)
}

// simplifyTo reaches the target and reports the cube size
{
  const r = simplifyTo(g, 800)
  assert.ok(r.index.length / 3 <= 800)
  assert.ok(r.index.length / 3 > 200, 'not far below the target')
  assert.ok(r.cell > 0 && r.cell < 0.5)
  const same = simplifyTo(g, 99999)
  assert.equal(same.cell, 0)
  assert.equal(same.index.length, g.index.length)
}

// pickLod: near shows full detail; farther, coarser levels once their error is under ~1.5 px
{
  const cells = [0, 0.02, 0.08]
  const px = 800 // pixels per metre at 1 m
  assert.equal(pickLod(cells, 2, px, 0), 0)
  assert.equal(pickLod(cells, 12, px, 0), 1) // 0.02 m * 800 / 12 = 1.3 px
  assert.equal(pickLod(cells, 50, px, 1), 2) // 0.08 * 800 / 50 = 1.3 px
  // hysteresis: just inside the switch point it keeps the coarser level
  const sw = (0.02 * px) / 1.5
  assert.equal(pickLod(cells, sw * 0.97, px, 1), 1)
  assert.equal(pickLod(cells, sw * 0.8, px, 1), 0)
}

// the cap: never coarser than maxCell, even if the target is not met
{
  const r = simplifyTo(g, 10, 0.05)
  assert.equal(r.cell, 0.05)
  assert.ok(r.index.length / 3 > 10)
}
// tiled UVs (past 0-1) do not block clustering
{
  const t = grid(20)
  const tiled = { ...t, uvs: t.uvs.map((u) => u * 30) }
  assert.ok(clusterSimplify(tiled, 0.2).length < t.index.length / 4)
}

// Crowd level: far fighters only, with a gap so one at the edge does not flicker.
{
  const ppm = 675 // a phone in landscape at 2x
  const edge = (CROWD.height * ppm) / CROWD.px
  assert.equal(wantsCrowd(10, ppm, false), false, 'a near fighter keeps the full model')
  assert.equal(wantsCrowd(edge * 1.02, ppm, false), true, 'past the edge: crowd')
  assert.equal(wantsCrowd(edge * 0.98, ppm, true), true, 'just inside the edge stays crowd')
  assert.equal(wantsCrowd(edge * 0.98, ppm, false), false, 'just inside the edge stays full')
  assert.equal(wantsCrowd(edge * 0.8, ppm, true), false, 'well inside: back to full')
  assert.ok(edge > 20 && edge < 30, `crowd from about 25 m on a phone (${edge.toFixed(1)})`)
}
// Culling: a sphere wholly outside any plane is not seen.
{
  const planes = [[1, 0, 0, 0], [0, 0, 1, 5]] as const // x >= 0 and z >= -5
  assert.equal(sphereSeen(planes, 3, 0, 0, 1), true)
  assert.equal(sphereSeen(planes, -0.5, 0, 0, 1), true, 'touching the edge counts')
  assert.equal(sphereSeen(planes, -3, 0, 0, 1), false)
  assert.equal(sphereSeen(planes, 3, 0, -9, 1), false)
}

// Step 27: levels by screen size: the same distance goes to the crowd sooner on a smaller screen
{
  const big = 900, small = 390
  let dBig = 1, dSmall = 1
  while (!wantsCrowd(dBig, big, false)) dBig++
  while (!wantsCrowd(dSmall, small, false)) dSmall++
  assert.ok(dSmall < dBig, `small screen goes to the crowd sooner (${dSmall} m vs ${dBig} m)`)
  // hysteresis: once in the crowd, it stays a little nearer before coming back
  assert.equal(wantsCrowd(dBig - 0.5, big, true), true)
}

// Step 27.1: the cross-fade takes LOD_FADE.time both ways and stays in 0..1
{
  let s = 0
  let t = 0
  while (s < 1) {
    s = stepFade(s, 1 / 60, true)
    t += 1 / 60
  }
  assert.ok(Math.abs(t - LOD_FADE.time) < 0.03, `fade in ${t}`)
  assert.equal(stepFade(1, 5, true), 1)
  assert.equal(stepFade(0.2, 5, false), 0)
  assert.equal(stepFade(0.5, -1, true), 0.5)
  // the pattern spreads evenly: at share k about k of the pixels show the captain, and none show both
  for (const k of [0.25, 0.5, 0.75]) {
    let cap = 0
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (ditherAt(x + 0.5, y + 0.5) < k) cap++
    assert.ok(Math.abs(cap / 4096 - k) < 0.04, `share ${k}: ${cap / 4096}`)
  }
}

console.log('lod tests passed')
