import assert from 'node:assert/strict'
import { PLANT_SHARE, WIND, WIND_GLSL, gustAt, waveAt, windBend } from './wind.ts'

// The direction is a unit vector.
assert.ok(Math.abs(Math.hypot(WIND.dirX, WIND.dirZ) - 1) < 1e-9)

// Gusts travel downwind at gustSpeed: the gust seen at a point now is seen dt later gustSpeed*dt further on.
for (const [x, z, t] of [[0, 0, 0], [30, -12, 4.2], [-80, 55, 17]]) {
  const dt = 1.3
  const now = gustAt(x, z, t)
  const later = gustAt(x + WIND.dirX * WIND.gustSpeed * dt, z + WIND.dirZ * WIND.gustSpeed * dt, t + dt)
  // (the curve term shifts a little across the wind, so allow a small difference)
  assert.ok(Math.abs(now - later) < 0.05, `gust travels ${now} vs ${later}`)
}

// Somewhere there is calm and somewhere a full gust.
let lo = 1
let hi = 0
let bendLo = 9
let bendHi = -9
for (let i = 0; i < 4000; i++) {
  const x = (i % 80) * 2.5 - 100
  const z = Math.floor(i / 80) * 4 - 100
  const g = gustAt(x, z, 3)
  lo = Math.min(lo, g)
  hi = Math.max(hi, g)
  assert.ok(g >= 0 && g <= 1)
  const w = waveAt(x, z, 3)
  assert.ok(w >= -1 && w <= 1)
  const b = windBend(x, z, 3)
  bendLo = Math.min(bendLo, b)
  bendHi = Math.max(bendHi, b)
}
assert.ok(lo < 0.02 && hi > 0.98, `gust range ${lo}..${hi}`)
// Plants always lean downwind a little, and a gust bends them at least three times as far.
assert.ok(bendLo > 0, `bend low ${bendLo}`)
assert.ok(bendHi > 3 * bendLo && bendHi < 1.8, `bend range ${bendLo}..${bendHi}`)

// The GLSL copy carries the same numbers.
assert.ok(WIND_GLSL.includes(`vec2(${WIND.dirX}, ${WIND.dirZ})`))
assert.ok(WIND_GLSL.includes('ebWindBend'))

// More plants on higher tiers.
assert.ok(PLANT_SHARE.low.grass < PLANT_SHARE.medium.grass && PLANT_SHARE.medium.grass < PLANT_SHARE.high.grass)
assert.ok(PLANT_SHARE.low.leaves < PLANT_SHARE.medium.leaves && PLANT_SHARE.medium.leaves < PLANT_SHARE.high.leaves)
assert.ok(PLANT_SHARE.low.petals < PLANT_SHARE.high.petals)

console.log('wind tests ok')
