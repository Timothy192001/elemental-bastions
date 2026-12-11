import assert from 'node:assert/strict'
import { LOCAL_LIGHT, cityWeight, localTint } from './local-light.ts'

const cities = [
  { el: 'fire', x: 104, z: -104 },
  { el: 'water', x: 104, z: 104 },
  { el: 'earth', x: -104, z: -104 },
  { el: 'air', x: -104, z: 104 },
]

// full strength in a city, none far away, smooth and never past 1 between
assert.equal(cityWeight(104, -104, cities[0]), 1)
assert.equal(cityWeight(0, 0, cities[0]), 0)
let last = 1
for (let d = 0; d <= 100; d += 5) {
  const w = cityWeight(104 - d, -104, cities[0])
  assert.ok(w <= last + 1e-9 && w >= 0 && w <= 1)
  last = w
}

// the Fire city warms the ground bounce, the Water city cools it, the open middle and Earth / Air stay plain
const fire = localTint(104, -104, cities)
assert.ok(fire.ground[0] > 1 && fire.ground[2] < 1)
const water = localTint(104, 104, cities)
assert.ok(water.ground[2] > 1 && water.ground[0] < 1)
for (const [x, z] of [[0, 0], [-104, -104], [-104, 104]]) {
  const t = localTint(x, z, cities)
  assert.deepEqual([...t.sky, ...t.ground], [1, 1, 1, 1, 1, 1])
}

// a gentle change: no channel moves by more than 30%
for (const k of [LOCAL_LIGHT.fire, LOCAL_LIGHT.water]) for (const v of [...k.sky, ...k.ground]) assert.ok(Math.abs(v - 1) <= 0.3)

// the output object is reused
const out = { sky: [1, 1, 1] as [number, number, number], ground: [1, 1, 1] as [number, number, number] }
assert.equal(localTint(0, 0, cities, out), out)

console.log('local-light tests passed')
