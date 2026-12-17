import assert from 'node:assert/strict'
import { AMB, AMB_LAYERS, ambienceAt, near, nearestBase, oneShotChance, type AmbPlace } from './ambience.ts'
import { SKIES } from './sky.ts'
import { BASE_POS, LAYOUTS } from './elements.ts'
import { landmarks } from './base-plan.ts'
import { HAZARDS, LAGOON } from './terrain.ts'

const at = (x: number, z: number, o: Partial<AmbPlace> = {}) => ambienceAt({ x, z, lift: 0, time: 'gold', rain: false, ...o })

assert.equal(near(0, 5, 10), 1)
assert.equal(near(10, 5, 10), 0)
assert.ok(near(7.5, 5, 10) > 0.4 && near(7.5, 5, 10) < 0.6)

// every layer stays 0..1 across the map
for (let x = -170; x <= 170; x += 17) {
  for (let z = -170; z <= 170; z += 17) {
    for (const rain of [false, true]) {
      const l = at(x, z, { rain, lift: 20 })
      for (const k of AMB_LAYERS) assert.ok(l[k] >= 0 && l[k] <= 1, `${k} ${x},${z}`)
    }
  }
}

// the lagoon laps where you stand in it, and not across the map
assert.ok(at(LAGOON.x, LAGOON.z).water > 0.7)
assert.equal(at(-100, -100).water, 0)
// the waterfall behind the Water base
const fl = landmarks('water', LAYOUTS.water.yaw)[0]
assert.equal(at(BASE_POS.water.x + fl.x, BASE_POS.water.z + fl.z).falls, 1)
assert.equal(at(0, 0).falls, 0)
// lava near the pools and the Fire base, not at Earth
const pool = HAZARDS.find((h) => h.kind === 'lava')!
assert.equal(at(pool.x, pool.z).lava, 1)
assert.ok(at(BASE_POS.fire.x, BASE_POS.fire.z).lava > 0.5)
assert.equal(at(BASE_POS.earth.x, BASE_POS.earth.z).lava, 0)
// no birds or insects at the Fire base
assert.equal(at(BASE_POS.fire.x, BASE_POS.fire.z).birds, 0)
assert.ok(at(-60, -40).birds > 0.3)
// birds at dawn, cicadas at dusk
assert.ok(at(-60, -40, { time: 'dawn' }).birds > at(-60, -40, { time: 'dusk' }).birds)
assert.ok(at(-60, -40, { time: 'dusk' }).cicadas > at(-60, -40, { time: 'dawn' }).cicadas)
// rain: rain layer on, cicadas off, birds fewer, wind up
const dry = at(-60, -40)
const wet = at(-60, -40, { rain: true })
assert.equal(dry.rain, 0)
assert.equal(wet.rain, 1)
assert.equal(wet.cicadas, 0)
assert.ok(wet.birds < dry.birds)
assert.ok(wet.wind > dry.wind)
// flying is windier
assert.ok(at(-60, -40, { lift: 10 }).wind > dry.wind)
// flags flap at the bases (Air's prayer flags most), not in the middle
assert.ok(at(BASE_POS.air.x, BASE_POS.air.z).flags > at(BASE_POS.earth.x, BASE_POS.earth.z).flags)
assert.equal(at(0, 0).flags, 0)

assert.equal(nearestBase(BASE_POS.water.x - 5, BASE_POS.water.z), 'water')
assert.equal(oneShotChance('birds', 0, 0.016), 0)
assert.ok(oneShotChance('lava', 1, 0.016) > 0 && oneShotChance('lava', 1, 0.016) < 0.1)
// every time of day has its bird and cicada level (the tables are casts: a missing one would play as NaN)
for (const id of Object.keys(SKIES) as (keyof typeof SKIES)[]) {
  assert.ok(Number.isFinite(AMB.birds[id]) && Number.isFinite(AMB.cicadas[id]), id)
}

console.log('ambience tests passed')
