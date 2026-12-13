// Tests for rock-look.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { ROCK_LOOK, chunkShape, creaseNormals, faceUvs, rockShade, spikeSoil } from './rock-look.ts'

const near = (a: number, b: number, e = 1e-5) => Math.abs(a - b) < e

// two triangles of one flat square: every normal straight up
{
  const flat = [0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1]
  const n = creaseNormals(flat)
  for (let i = 0; i < 6; i++) assert.ok(near(n[i * 3 + 1], 1) || near(n[i * 3 + 1], -1), 'flat square shades flat')
  assert.ok(near(n[1], n[16]), 'both triangles agree')
}

// a 90 degree fold stays sharp; a 20 degree fold is smoothed into one surface
const fold = (deg: number) => {
  const a = (deg * Math.PI) / 180
  // triangle 1 on the floor, triangle 2 rising from the shared edge x = 0..1, z = 0
  const p2 = [0, Math.sin(a), -Math.cos(a)]
  return [0, 0, 0, 1, 0, 0, 0.5, 0, 1, /* */ 0, 0, 0, 1, 0, 0, 0.5 + p2[0], p2[1], p2[2]]
}
{
  const sharp = creaseNormals(fold(90))
  const soft = creaseNormals(fold(160))
  // corner 0 (shared) of triangle 1: sharp keeps triangle 1's own facing, soft leans toward triangle 2
  const lean = (n: Float32Array) => Math.abs(n[2])
  assert.ok(lean(sharp) < 1e-5, 'a right-angle split edge stays sharp')
  assert.ok(lean(soft) > 0.05, 'a gentle bend is shaded smooth')
  for (let i = 0; i < sharp.length; i += 3) assert.ok(near(Math.hypot(sharp[i], sharp[i + 1], sharp[i + 2]), 1), 'unit normals')
}

// per-face uvs: a face looking up is projected on x and z, a face looking along x on z and y
{
  const up = [0, 0, 0, 1, 0, 1, 1, 0, 0]
  const uv = faceUvs(up, 2)
  assert.deepEqual(Array.from(uv), [0, 0, 2, 2, 2, 0], 'up face uses x and z')
  const side = [0, 0, 0, 0, 1, 0, 0, 0, 1]
  const uv2 = faceUvs(side, 1)
  assert.deepEqual(Array.from(uv2), [0, 0, 0, 1, 1, 0], 'side face uses z and y')
}

// shading: hollows darker, the underside soiled, split faces fresh and cleaner, the top clean
{
  const [h0] = rockShade(1, false, 0.5)
  const [h1] = rockShade(0.85, false, 0.5)
  assert.equal(h0, 0)
  assert.ok(h1 > 0.3 && h1 <= 1, 'a pushed-in corner is a hollow')
  assert.equal(rockShade(1, false, 0.8)[2], 0, 'no soil on top')
  const under = rockShade(1, false, -1)[2]
  assert.ok(near(under, ROCK_LOOK.soilMost), 'soil on the underside')
  assert.ok(rockShade(1, true, -1)[2] < under * 0.5, 'less soil on a fresh split face')
  assert.equal(rockShade(1, true, 0)[1], 1)
  assert.ok(spikeSoil(0) > 0.8 && spikeSoil(ROCK_LOOK.spikeSoil) === 0 && spikeSoil(1) === 0, 'soil only at a spike\'s foot')
}

// chunk proportions: flakes are flat, shards long, all keep about the same volume
{
  const flake = chunkShape(0.1, 1), shard = chunkShape(0.5, 1), lump = chunkShape(0.9, 0)
  assert.ok(flake.sy < 0.7, 'a flake is flat')
  assert.ok(shard.sz > 1.4, 'a shard is long')
  for (const c of [flake, shard, lump]) assert.ok(near(c.sx * c.sy * c.sz, 1, 1e-9), 'same volume')
  for (const c of [flake, shard, lump]) for (const v of [c.sx, c.sy, c.sz]) assert.ok(v > 0.3 && v < 2, 'no needle or pancake')
}

console.log('rock-look tests passed')
