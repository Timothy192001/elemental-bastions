import assert from 'node:assert/strict'
import { BASE_POS, ROAD_LIST } from './elements.ts'
import { CITY } from './base-plan.ts'
import { CONQUEST_POSTS } from './conquest.ts'
import { BASTIONS, RUINED_PLAIN } from './map-defs.ts'
import { mapProblem, useMap } from './maps.ts'
import { RUIN, RUINS, layRuins, pieceColliders, ruinAt } from './ruins.ts'

// The first map has no ruins.
assert.equal(RUINS.length, 0)
assert.deepEqual(layRuins(BASTIONS), [])
assert.equal(mapProblem(RUINED_PLAIN), null)

useMap('ruined-plain')
assert.ok(RUINS.length >= 30, `only ${RUINS.length} ruins`)
// Seeded: the same map lays out the same ruins.
assert.deepEqual(layRuins(RUINED_PLAIN), RUINS)
// Every kind shows up.
for (const k of ['house', 'hall', 'wall', 'tower', 'gate']) assert.ok(RUINS.some((s) => s.kind === k), k)

const segDist = (x: number, z: number, s: { x1: number; z1: number; x2: number; z2: number }) => {
  const dx = s.x2 - s.x1
  const dz = s.z2 - s.z1
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - (s.x1 + dx * t), z - (s.z1 + dz * t))
}
for (const site of RUINS) {
  // clear of cities (and their gate towers), roads and Conquest posts
  for (const b of Object.values(BASE_POS)) assert.ok(Math.hypot(site.x - b.x, site.z - b.z) >= CITY.wallR + RUIN.cityGap + site.r - 1e-9)
  for (const s of ROAD_LIST) assert.ok(segDist(site.x, site.z, s) >= RUIN.roadGap + site.r - 1e-9)
  for (const p of CONQUEST_POSTS) assert.ok(Math.hypot(site.x - p.x, site.z - p.z) >= p.radius + RUIN.postGap + site.r - 1e-9)
  // no two overlap
  for (const o of RUINS) if (o !== site) assert.ok(Math.hypot(o.x - site.x, o.z - site.z) >= o.r + site.r + RUIN.siteGap - 1e-9)
  // pieces and colliders stay near their site, and no collider sits on a road
  for (const p of site.pieces) assert.ok(Math.hypot(p.x - site.x, p.z - site.z) < site.r + 6, `${site.kind} piece ${p.t} strays`)
  for (const c of site.colliders) {
    for (const s of ROAD_LIST) assert.ok(segDist(c.x, c.z, s) > c.r + 1, 'collider on a road')
  }
  assert.equal(ruinAt(site.x, site.z), site)
}
// A short wall stub does not block; a tall one does, along its length.
const low = pieceColliders([{ t: 'stub', x: 0, z: 0, yaw: 0, len: 4, th: 0.5, h: 3, cols: [0.4, 0.6, 0.5, 0.3], lean: 0, plaster: 0 }])
assert.equal(low.length, 0)
const tall = pieceColliders([{ t: 'stub', x: 0, z: 0, yaw: 0, len: 4, th: 0.5, h: 3, cols: [2, 2.5, 2.2, 2], lean: 0, plaster: 0 }])
assert.ok(tall.length >= 3)
assert.ok(Math.min(...tall.map((c) => c.x)) <= -1.9 && Math.max(...tall.map((c) => c.x)) >= 1.9)

// Back on the first map the ruins are gone.
useMap('bastions')
assert.equal(RUINS.length, 0)
console.log('ruins tests passed')
