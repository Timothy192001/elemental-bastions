import assert from 'node:assert/strict'
import { ASH, DEFAULT_WEATHER, RANDOM_RAIN, ashDensity, normalizeWeather, pickWeather, weatherLook } from './weather.ts'
import { SKIES } from './sky.ts'

// settings
assert.equal(DEFAULT_WEATHER, 'clear')
assert.equal(normalizeWeather('rain'), 'rain')
assert.equal(normalizeWeather('snow'), 'clear')
assert.equal(normalizeWeather(undefined), 'clear')
assert.equal(pickWeather('clear', 0), 'clear')
assert.equal(pickWeather('rain', 0.99), 'rain')
assert.equal(pickWeather('random', RANDOM_RAIN - 0.01), 'rain')
assert.equal(pickWeather('random', RANDOM_RAIN + 0.01), 'clear')

// clear weather leaves every sky as it is; rain darkens it, thickens the fog and the clouds
for (const look of Object.values(SKIES)) {
  assert.equal(weatherLook(look, 'clear'), look)
  const r = weatherLook(look, 'rain')
  assert.ok(r.sunIntensity < look.sunIntensity * 0.5, 'rain hides the sun')
  assert.ok(r.fogFar < look.fogFar && r.fogNear < look.fogNear, 'rain brings the fog in')
  assert.ok(r.cloudCover >= 0.95, 'rain is overcast')
  assert.ok(r.exposure < look.exposure)
  const sat = (c: number[]) => Math.max(...c) - Math.min(...c)
  assert.ok(sat(r.horizon) < sat(look.horizon), 'rain greys the horizon')
  assert.equal(r.sunAzimuth, look.sunAzimuth, 'the sun stays where it is')
  for (const v of [...r.horizon, ...r.zenith, ...r.mid]) assert.ok(v >= 0 && v <= 1)
}

// ash: thick at the Fire base, gone far away, never rising with distance
assert.equal(ashDensity(ASH.x, ASH.z), 1)
assert.equal(ashDensity(-ASH.x, -ASH.z), 0)
let prev = 1
for (let d = 0; d < 90; d += 3) {
  const a = ashDensity(ASH.x + d, ASH.z)
  assert.ok(a <= prev + 1e-9)
  prev = a
}

console.log('weather tests ok')
