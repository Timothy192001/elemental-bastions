import assert from 'node:assert/strict'
import { CALDERA, SIDES, bowlHeight, calderaBases, calderaHeight, gateToShoreSlope, notchCut, rimRise } from './caldera.ts'

// heights at the centre, the waterline, the shore, the terraces and the rim (look plan Step 85 / 86)
{
  const { lake, shore, city, rim, fieldLimit, worldHalf } = CALDERA
  assert.equal(bowlHeight(0, 0), lake.floor)
  assert.ok(Math.abs(bowlHeight(lake.r, 0) - lake.surface) < 1e-9, 'lake edge at the waterline')
  assert.ok(Math.abs(bowlHeight(shore.r, 0)) < 1e-9, 'shore at 0')
  for (let r = 0; r < rim.to; r += 2) assert.ok(bowlHeight(r + 2, 0) >= bowlHeight(r, 0) - 1e-9, `bowl rises outward at ${r}`)
  for (const b of Object.values(calderaBases())) {
    assert.equal(calderaHeight(b.x, b.z), city.height)
    assert.equal(calderaHeight(b.x * (1 - (city.plateau - 1) / city.dist), b.z * (1 - (city.plateau - 1) / city.dist)), city.height, 'terrace flat to its edge')
  }
  // the rim: highest at the north, the notch lowest at the west
  assert.ok(rimRise(0) > rimRise(Math.PI), 'north rim higher than south')
  assert.ok(bowlHeight(rim.to, Math.PI / 2) < bowlHeight(rim.to, 0) - 20, 'west notch cut down')
  assert.equal(notchCut(0, 230), 0)
  // the guide's rules (docs/adding-a-map.md) and the caldera's own
  const bases = Object.values(calderaBases())
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(bases[i].x - bases[j].x, bases[i].z - bases[j].z) >= 106)
  assert.ok(city.dist + 44 + 4 <= fieldLimit, 'wall plus 4 m inside the field')
  assert.ok(fieldLimit + 10 <= worldHalf)
  assert.ok(city.plateau >= 52)
  assert.ok(city.dist - city.plateau - city.ramp > shore.r, 'each terrace ramp ends outside the shore ring')
  assert.ok(fieldLimit < rim.from, 'play ends at the rim foot')
  for (const s of Object.keys(SIDES) as (keyof typeof SIDES)[]) assert.ok(gateToShoreSlope(s) <= CALDERA.maxPathSlope, `${s} gate to shore`)
  console.log('caldera tests passed')
}
