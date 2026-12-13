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

// ---- the Hollow Citadel's ground (MASTER_PLAN 10.2): last, it switches the rules to that map ----
{
  const { applyMapLayout } = await import('./elements.ts')
  const { applyMapTerrain, naturalHeight, groundShapes, cutDepth } = await import('./terrain.ts')
  const { HOLLOW_CITADEL, BASTIONS } = await import('./map-defs.ts')
  const { FORT, featuresOf, fortressFeatures } = await import('./fortress.ts')
  assert.equal(groundShapes(), 0, 'no shapes on the first map')
  applyMapLayout(HOLLOW_CITADEL)
  applyMapTerrain(HOLLOW_CITADEL)
  assert.ok(groundShapes() > 20)
  const fs = fortressFeatures(HOLLOW_CITADEL.fortress!)
  // a channel's profile: full on the floor, nothing past its top
  assert.equal(cutDepth(0, 3, 1.5, 2), 2)
  assert.equal(cutDepth(3, 3, 1.5, 2), 0)
  assert.ok(cutDepth(2.2, 3, 1.5, 2) > 0 && cutDepth(2.2, 3, 1.5, 2) < 2)
  // the outer trench: its floor is its depth under the hills, its lips at the hills (away from crossings and forts)
  const O = FORT.outer
  for (const x of [-200, -60, 60, 200]) {
    const t = featuresOf(fs, 'trench')[0]
    // the trench's z at x (it wobbles a little)
    let tz = t.pts[0].z
    for (let i = 0; i + 1 < t.pts.length; i++) if (x >= t.pts[i].x && x <= t.pts[i + 1].x) tz = t.pts[i].z + ((t.pts[i + 1].z - t.pts[i].z) * (x - t.pts[i].x)) / (t.pts[i + 1].x - t.pts[i].x)
    assert.ok(Math.abs(naturalHeight(x, tz) - heightAt(x, tz) - O.trench.depth) < 0.15, `trench floor at x ${x}`)
    assert.ok(Math.abs(naturalHeight(x, tz - 5) - heightAt(x, tz - 5)) < 0.05, `south lip at x ${x}`)
    assert.ok(Math.abs(naturalHeight(x, tz + O.palisade.off + 0.5) - heightAt(x, tz + O.palisade.off + 0.5)) < 0.3, `the palisade's lip at x ${x}`)
  }
  // crossings and the drawbridge are not cut
  for (const c of featuresOf(fs, 'crossing')) assert.ok(Math.abs(naturalHeight(c.x, c.z) - heightAt(c.x, c.z)) < 0.05, `crossing at ${c.x}, ${c.z}`)
  const br = featuresOf(fs, 'bridge').find((b) => !b.deck)!
  assert.ok(Math.abs(naturalHeight(br.x, br.z) - heightAt(br.x, br.z)) < 0.05, 'the drawbridge')
  // the moat is cut its water depth plus half a metre
  const mz = featuresOf(fs, 'moat')[0].pts[0].z
  assert.ok(Math.abs(naturalHeight(60, mz) - heightAt(60, mz) - (FORT.curtain.moat.depth + 0.5)) < 0.15, 'the moat')
  // the inner ward's rock: 6 m up inside, the ramp road climbs no steeper than 30°
  const I = FORT.inner
  assert.ok(Math.abs(heightAt(50, 160) - naturalHeight(50, 160) - I.rockH) < 0.05, 'on the rock')
  assert.ok(Math.abs(heightAt(0, I.z) - naturalHeight(0, I.z) - I.rockH) < 0.05, 'the inner gate stands on the rock')
  let steep = 0
  for (let z = I.ramp.from - 2; z <= I.z; z += 0.5) steep = Math.max(steep, Math.abs(heightAt(0, z + 0.5) - heightAt(0, z)) / 0.5)
  assert.ok(steep < Math.tan(Math.PI / 6), `ramp road slope ${steep.toFixed(2)}`)
  // the valley's cliffs rise behind the curtain wall's ends, not in front of it
  assert.ok(heightAt(200, 120) - naturalHeight(200, 120) > 15, 'cliffs east')
  assert.ok(heightAt(-200, 120) - naturalHeight(-200, 120) > 15, 'cliffs west')
  assert.ok(Math.abs(heightAt(200, 20) - naturalHeight(200, 20)) < 0.05, 'open ground in front of the wall')
  // a fort's ground is flat
  const fo = featuresOf(fs, 'fort')[0]
  assert.ok(Math.abs(heightAt(fo.x - 8, fo.z - 8) - heightAt(fo.x + 8, fo.z + 8)) < 0.02, 'fort floor flat')
  // and back to the first map: no shapes left
  applyMapLayout(BASTIONS)
  applyMapTerrain(BASTIONS)
  assert.equal(groundShapes(), 0)
  console.log('fortress ground ok')
}
