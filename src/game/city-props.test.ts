import assert from 'node:assert/strict'
import { CITY, cityLots, cityYards, palaceSpot } from './base-plan.ts'
import { PROP_KINDS, propSpots } from './city-props.ts'

for (const id of ['earth', 'fire', 'air', 'water'] as const) {
  for (const yaw of [0, 1.1, -2.4]) {
    const spots = propSpots(id, yaw)
    assert.ok(spots.length >= 20, `${id} has props (${spots.length})`)
    assert.ok(spots.every((s) => PROP_KINDS.includes(s.kind)))
    assert.equal(spots.filter((s) => s.kind === 'scaffold').length, 1)
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const rx = Math.cos(yaw)
    const rz = -Math.sin(yaw)
    const lots = cityLots(id, yaw)
    for (const s of spots) {
      const r = Math.hypot(s.x, s.z)
      // inside the wall, outside the plaza
      assert.ok(r < CITY.wallR - 1.5 && r > CITY.plazaR, `${id} ${s.kind} at r ${r.toFixed(1)}`)
      // never on the avenue from the gate to the core, nor in the gate's way
      const along = s.x * fx + s.z * fz
      const lat = s.x * rx + s.z * rz
      assert.ok(!(along > -2 && Math.abs(lat) < CITY.avenueHalf + 0.5), `${id} ${s.kind} on the avenue`)
      // never inside a house
      for (const l of lots) assert.ok(Math.hypot(s.x - l.x, s.z - l.z) > Math.min(l.w, l.d) / 2 - 0.2, `${id} ${s.kind} inside a house`)
      // never inside the palace
      for (const c of palaceSpot(yaw).colliders) assert.ok(Math.hypot(s.x - c.x, s.z - c.z) > c.r, `${id} ${s.kind} in the palace`)
    }
    // the same every time
    assert.deepEqual(propSpots(id, yaw), spots)
  }
  // yards are the lots left empty: none overlaps a house
  for (const y of cityYards(id, 0)) for (const l of cityLots(id, 0)) assert.ok(Math.hypot(y.x - l.x, y.z - l.z) > 2)
}
// the four cities differ
const kinds = (id: 'earth' | 'fire' | 'air' | 'water') => new Set(propSpots(id, 0).map((s) => s.kind))
assert.ok(kinds('air').has('laundry') && !kinds('fire').has('laundry'))
assert.ok(kinds('fire').has('rack') && !kinds('air').has('rack'))
console.log('city-props tests passed')
import { chimneySpots, plazaLanterns } from './city-props.ts'
for (const yaw of [0, 2]) {
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  for (const p of plazaLanterns(yaw)) {
    assert.ok(Math.hypot(p.x, p.z) < CITY.plazaR)
    const along = p.x * fx + p.z * fz
    const lat = p.x * Math.cos(yaw) - p.z * Math.sin(yaw)
    assert.ok(!(along > -2 && Math.abs(lat) < CITY.avenueHalf), 'plaza lantern on the avenue')
  }
  for (const id of ['earth', 'fire', 'air', 'water'] as const) {
    const ch = chimneySpots(id, yaw)
    assert.ok(ch.length >= 1, `${id} has smoke`)
    for (const c of ch) assert.ok(c.y > 4 && Math.hypot(c.x, c.z) < CITY.wallR)
  }
}
assert.ok(chimneySpots('earth', 0).length > chimneySpots('air', 0).length)
console.log('plaza / smoke tests passed')
