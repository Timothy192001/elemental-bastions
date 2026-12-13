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
// Step 70: lanterns along the roads
{
  const { waySpots, WAYSIDE } = await import('./map-look.ts')
  const segs = [{ x1: -100, z1: 0, x2: 100, z2: 0 }, { x1: 0, z1: -100, x2: 0, z2: 100 }]
  const spots = waySpots(segs, () => false)
  assert.ok(spots.length >= 8)
  for (const p of spots) {
    const off = Math.min(Math.abs(p.z), Math.abs(p.x))
    assert.ok(Math.abs(off - WAYSIDE.side) < 1e-6, 'beside the road, not on it')
    for (const q of spots) if (q !== p) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= WAYSIDE.gap)
    // facing the road: its facing points back toward the road's line
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw)
    const toward = Math.abs(p.z) < Math.abs(p.x) ? -Math.sign(p.z) * fz : -Math.sign(p.x) * fx
    assert.ok(toward > 0.99)
  }
  // both sides used
  const left = spots.filter((p) => Math.abs(p.z) < Math.abs(p.x) && p.z > 0).length
  const right = spots.filter((p) => Math.abs(p.z) < Math.abs(p.x) && p.z < 0).length
  assert.ok(left > 0 && right > 0)
  // skipped spots are left out
  assert.equal(waySpots(segs, () => true).length, 0)
}
console.log('map-look tests passed')

// Steps 90 / 94: trees per side of a map
{
  const { sideTrees, spotHash } = await import('./map-look.ts')
  const cal = lookFor('kagami-caldera')
  assert.equal(sideTrees(LOOK_BASTIONS, 120, 0), null, 'the Bastions have no tree sides')
  assert.equal(sideTrees(cal, 20, 0), null, 'nothing near the centre')
  const east = sideTrees(cal, -150, 10)
  assert.ok(east && east.keep! < 1 && east.bare! > 0, 'east (-x) has scorched, thinned maples')
  assert.ok(east!.maple!.some((c) => ((c >> 16) & 255) < 110), 'some crowns are scorched dark')
  assert.ok(east!.maple!.some((c) => ((c >> 16) & 255) > 150 && ((c >> 8) & 255) < 70), 'and some are red maples')
  const south = sideTrees(cal, 5, -150)
  assert.ok(south && south.maple && !south.keep, 'south is gold and full')
  assert.ok(sideTrees(cal, 0, 150)?.pine, 'north has its own pines')
  assert.ok(sideTrees(cal, 150, 0)?.maple, 'west has its own maples')
  for (const [x, z] of [[3, 4], [-120, 77], [0.5, -9]]) {
    const h = spotHash(x, z, 2)
    assert.ok(h >= 0 && h < 1)
    assert.equal(h, spotHash(x, z, 2), 'steady')
  }
}
