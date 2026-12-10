import assert from 'node:assert/strict'
import { ROAD_LIST } from './elements.ts'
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

// the arena (the Ruined Plain has no cities): walls first, then the fallen houses
const houses = RUINS.filter((r) => r.kind !== 'arena')
assert.ok(RUINS.some((r) => r.kind === 'arena'), 'the arena walls')
assert.ok(houses.length >= 30, `only ${houses.length} houses`)
assert.equal(ROAD_LIST.length, 0, 'no roads between cities in an arena')
for (const site of houses) {
  // no two houses overlap
  for (const o of houses) if (o !== site) assert.ok(Math.hypot(o.x - site.x, o.z - site.z) >= o.r + site.r + RUIN.siteGap - 1e-9)
  // pieces stay near their site
  for (const p of site.pieces) assert.ok(Math.hypot(p.x - site.x, p.z - site.z) < site.r + 6, `${site.kind} piece ${p.t} strays`)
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
