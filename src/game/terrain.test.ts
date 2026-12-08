import assert from 'node:assert/strict'
import { BASE_POS, FIELD_LIMIT, LAYOUTS } from './elements.ts'
import { GROUND_CELL, HAZARDS, LAGOON, RIDGES, TERRAIN, heightAt, ridgeColliders, slopeAt, surfaceAt, valueNoise } from './terrain.ts'

// Deterministic.
assert.equal(heightAt(12.3, -45.6), heightAt(12.3, -45.6), 'same answer every time')
for (let i = 0; i < 200; i++) {
  const v = valueNoise(i * 0.37, i * -0.61)
  assert.ok(v >= -1 && v <= 1, 'noise stays in -1..1')
}

// Bases sit on flat raised ground; cores and spawns are on it.
for (const id of Object.keys(BASE_POS) as (keyof typeof BASE_POS)[]) {
  const p = BASE_POS[id]
  for (const [dx, dz] of [[0, 0], [20, 0], [0, -25], [-18, 18]]) {
    assert.ok(Math.abs(heightAt(p.x + dx, p.z + dz) - TERRAIN.plateauHeight) < 1e-6, `${id} base is flat at plateau height`)
  }
  const sp = LAYOUTS[id].spawn
  assert.ok(Math.abs(heightAt(sp.x, sp.z) - TERRAIN.plateauHeight) < 1e-6, `${id} spawn on the plateau`)
}
assert.ok(Math.abs(heightAt(LAGOON.x, LAGOON.z) - TERRAIN.plateauHeight) < 1e-6, 'lagoon flat')

// Hazard pools lie flat.
for (const hz of HAZARDS) {
  const c = heightAt(hz.x, hz.z)
  assert.ok(Math.abs(heightAt(hz.x + hz.r * 0.7, hz.z) - c) < 0.02, 'hazard pool is flat')
}

// Real hills in the open field, but walkable: gentle slopes away from ridges.
let lo = Infinity
let hi = -Infinity
let steep = 0
let samples = 0
for (let x = -FIELD_LIMIT + 10; x <= FIELD_LIMIT - 10; x += 7) {
  for (let z = -FIELD_LIMIT + 10; z <= FIELD_LIMIT - 10; z += 7) {
    const nearRidge = RIDGES.some((r) => {
      const abx = r.bx - r.ax
      const abz = r.bz - r.az
      const t = Math.max(0, Math.min(1, ((x - r.ax) * abx + (z - r.az) * abz) / (abx * abx + abz * abz)))
      return Math.hypot(x - (r.ax + abx * t), z - (r.az + abz * t)) < r.width + 1
    })
    const h = heightAt(x, z)
    lo = Math.min(lo, h)
    hi = Math.max(hi, h)
    if (!nearRidge) {
      samples++
      if (slopeAt(x, z) > 0.5) steep++
    }
  }
}
assert.ok(hi - lo > 4, `the field has real height differences (${(hi - lo).toFixed(1)} m)`)
assert.ok(steep / samples < 0.02, `open ground is walkable (steep share ${(steep / samples).toFixed(3)})`)

// Ridges rise well above their surroundings and have colliders along them.
for (const r of RIDGES) {
  const mx = (r.ax + r.bx) / 2
  const mz = (r.az + r.bz) / 2
  const off = r.width * 2.5
  const nx = -(r.bz - r.az)
  const nz = r.bx - r.ax
  const nl = Math.hypot(nx, nz)
  const side = heightAt(mx + (nx / nl) * off, mz + (nz / nl) * off)
  assert.ok(heightAt(mx, mz) - side > r.height * 0.5, 'ridge crest stands out')
}
const cols = ridgeColliders()
assert.ok(cols.length > RIDGES.length * 4, 'ridges have colliders along their length')

// Nothing blocks the bases.
for (const id of Object.keys(BASE_POS) as (keyof typeof BASE_POS)[]) {
  const p = BASE_POS[id]
  for (const r of RIDGES) assert.ok(Math.hypot((r.ax + r.bx) / 2 - p.x, (r.az + r.bz) / 2 - p.z) > TERRAIN.plateauRadius + 10, 'ridges stay off the bases')
}

// The rim climbs past the field edge.
assert.ok(heightAt(FIELD_LIMIT + 18, 0) > heightAt(FIELD_LIMIT - 30, 0) + 3, 'the field is ringed by higher ground')

console.log('terrain tests passed')

// surfaceAt: the drawn ground matches heightAt at every mesh vertex and stays close between them.
{
  for (let i = 0; i < 200; i++) {
    const x = (i * 7) % 300 - 150
    const z = ((i * 13) % 300) - 150
    const vx = Math.round(x / GROUND_CELL) * GROUND_CELL
    const vz = Math.round(z / GROUND_CELL) * GROUND_CELL
    assert.ok(Math.abs(surfaceAt(vx, vz) - heightAt(vx, vz)) < 1e-9, 'vertex')
    const px = x + 0.37
    const pz = z + 1.21
    assert.ok(Math.abs(surfaceAt(px, pz) - heightAt(px, pz)) < 0.6, 'between vertices')
  }
}
console.log('surfaceAt ok')
