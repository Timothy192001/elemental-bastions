import assert from 'node:assert/strict'
import { LOOK_BASTIONS, LOOK_KEEP, lookFor, lum } from './map-look.ts'

const L = LOOK_BASTIONS.land
const warm = (c: number[]) => c[0] - c[2]
// Step 65.3: each land has its own colour, and they read as ground (no blue or white land)
for (const id of ['earth', 'fire', 'air', 'water'] as const) {
  for (const c of [L[id].ground, L[id].groundAlt]) {
    assert.ok(c.every((v) => v >= 0 && v <= 255))
    assert.ok(c[2] <= Math.max(c[0], c[1]) + 4, `${id} land is not blue`)
    assert.ok(lum(c) > 30 && lum(c) < 200, `${id} land is neither black nor white`)
  }
}
assert.ok(warm(L.fire.ground) > warm(L.earth.ground) && warm(L.fire.ground) > 40, 'Fire is red-brown')
assert.ok(Math.abs(L.fire.groundAlt[0] - L.fire.groundAlt[2]) < 16, "Fire's second colour is ash grey")
assert.ok(L.earth.ground[1] > L.earth.ground[0], "Earth's moss is green")
assert.ok(lum(L.air.groundAlt) > lum(L.earth.ground) + 40, 'Air is pale stone')
assert.ok(L.air.ground[1] > L.air.ground[0] && L.air.ground[1] > L.air.ground[2], 'Air grass is silver-green')
assert.ok(lum(L.water.ground) < lum(L.earth.ground) && lum(L.water.groundAlt) < 60, 'Water is dark loam')
assert.equal(lookFor('bastions'), LOOK_BASTIONS)
assert.equal(lookFor('ruined-plain'), LOOK_KEEP, 'other maps keep their colours until their own steps')
console.log('map-look tests passed')
