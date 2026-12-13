import assert from 'node:assert/strict'
import { ASH, DEFAULT_WEATHER, MIST, RANDOM_MIST, RANDOM_RAIN, ashDensity, normalizeWeather, pickWeather, weatherLook } from './weather.ts'
import { SKIES } from './sky.ts'

// settings
assert.equal(DEFAULT_WEATHER, 'clear')
assert.equal(normalizeWeather('rain'), 'rain')
assert.equal(normalizeWeather('snow'), 'clear')
assert.equal(normalizeWeather(undefined), 'clear')
assert.equal(pickWeather('clear', 0), 'clear')
assert.equal(pickWeather('rain', 0.99), 'rain')
assert.equal(pickWeather('random', RANDOM_RAIN - 0.01), 'rain')
assert.equal(pickWeather('random', RANDOM_RAIN + 0.01), 'mist')
assert.equal(pickWeather('random', RANDOM_RAIN + RANDOM_MIST + 0.01), 'clear')
assert.equal(normalizeWeather('mist'), 'mist')
assert.equal(pickWeather('mist', 0), 'mist')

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

// mist (look plan Step 17.2): softer sun, more fill, the fog closer but never on a fighter within 45 m, paler
for (const look of Object.values(SKIES)) {
  const m = weatherLook(look, 'mist')
  assert.ok(m.sunIntensity < look.sunIntensity && m.sunIntensity > weatherLook(look, 'rain').sunIntensity, 'soft sun')
  assert.ok(m.hemiIntensity > look.hemiIntensity, 'more fill')
  // (a dark night fog, `fogClose`, may come closer: it reads as darkness, checked in atmosphere.test.ts)
  assert.ok(m.fogFar < look.fogFar && (look.fogClose ? m.fogNear < look.fogNear : m.fogNear >= 45) && m.fogNear < m.fogFar)
  assert.equal(m.sunAzimuth, look.sunAzimuth)
  for (const v of [...m.horizon, ...m.zenith, ...m.mid]) assert.ok(v >= 0 && v <= 1)
}
assert.ok(MIST.cards.low <= MIST.cards.medium && MIST.cards.medium <= MIST.cards.high && MIST.alpha < 0.4)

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
