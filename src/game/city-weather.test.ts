import assert from 'node:assert/strict'
import { WALL_WEATHER, weatherAt, weatherGlsl } from './city-weather.ts'

// darker at the footing than up the wall
for (const id of ['earth', 'fire', 'air', 'water'] as const) {
  assert.ok(weatherAt(id, 0.2, 0, 0.3).dark > weatherAt(id, 5, 0, 0.3).dark, `${id} footing darker`)
}
// Air stays clean: little darkening anywhere, no moss, no salt
for (const h of [0, 1, 3, 8]) {
  const w = weatherAt('air', h, 1, 0.99)
  assert.ok(w.dark <= 0.16 && w.moss === 0 && w.salt === 0, `air clean at ${h}`)
}
// moss on Earth's tops, none on Fire
assert.ok(weatherAt('earth', 6, 1, 0.9).moss > 0.4)
assert.equal(weatherAt('fire', 6, 1, 0.9).moss, 0)
// soot only high on Fire's walls
assert.ok(weatherAt('fire', 9, 0, 0.9).dark > weatherAt('fire', 9, 0, 0.1).dark + 0.3)
assert.ok(weatherAt('earth', 9, 0, 0.9).dark < 0.2)
// Water: algae at the waterline, salt just above it
assert.ok(weatherAt('water', 0.1, 0, 0.5).moss > 0.4)
assert.ok(weatherAt('water', 1.5, 0, 0.8).salt > 0.15)
assert.equal(weatherAt('water', 4, 0, 0.8).salt, 0)
// never fully black
for (const id of Object.keys(WALL_WEATHER) as (keyof typeof WALL_WEATHER)[]) assert.ok(weatherAt(id, 10, 0, 1).dark <= 0.85)
// the GLSL has no bad literals
assert.ok(!/\d+\.\d+\.\d/.test(weatherGlsl('earth')))
console.log('city-weather tests passed')
import { windowGlow } from './city-weather.ts'
// windows: dim in gold afternoon light, bright at dusk, in between at dawn
assert.ok(windowGlow(0.29) < 0.1)
assert.ok(windowGlow(0.09) > 0.9)
assert.ok(windowGlow(0.16) > 0.4 && windowGlow(0.16) < 0.9)
assert.equal(windowGlow(1), 0)
console.log('window glow tests passed')
