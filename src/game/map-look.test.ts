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
// Step 66: colour fields
{
  const { fieldAt, isFlower, FIELD_COLORS } = await import('./map-look.ts')
  for (const look of [LOOK_BASTIONS, LOOK_KEEP]) {
    for (const id of ['earth', 'fire', 'air', 'water'] as const) {
      const sum = look.fields[id].reduce((a, f) => a + f.share, 0)
      assert.ok(Math.abs(sum - 1) < 1e-9, `${id} field shares add up to 1`)
    }
  }
  const f = LOOK_BASTIONS.fields.fire
  assert.equal(fieldAt(f, 0), 'gold')
  assert.equal(fieldAt(f, 0.7), 'red')
  assert.equal(fieldAt(f, 0.99), 'green')
  assert.equal(fieldAt(f, 1.5), 'green')
  // each share of n gives its field about its share of the land
  const counts: Record<string, number> = {}
  for (let i = 0; i < 1000; i++) {
    const k = fieldAt(LOOK_BASTIONS.fields.water, i / 1000)
    counts[k] = (counts[k] ?? 0) + 1
  }
  assert.equal(counts.green, 600)
  assert.ok(isFlower('red') && isFlower('white') && !isFlower('gold'))
  assert.ok(FIELD_COLORS.gold > 0)
  // Bastions has flowers somewhere and each land differs from the others
  const sig = (id: 'earth' | 'fire' | 'air' | 'water') => LOOK_BASTIONS.fields[id].map((x) => x.kind + x.share).join()
  assert.equal(new Set(['earth', 'fire', 'air', 'water'].map((i) => sig(i as 'earth'))).size, 4)
}
console.log('map-look tests passed')
