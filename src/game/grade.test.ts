import assert from 'node:assert/strict'
import { GRADES, GRADE_LIMIT, LUT_SIZE, gradeFor, lutCoord, makeLut } from './grade.ts'
import { SKIES } from './sky.ts'

// a grade for every time of day, and nothing extra
assert.deepEqual(Object.keys(GRADES).sort(), Object.keys(SKIES).sort())

for (const [id, g] of Object.entries(GRADES)) {
  for (const c of [g.tint, g.shadow, g.high]) for (const v of c) assert.ok(Math.abs(v - 1) <= GRADE_LIMIT, `${id} channel ${v}`)
  assert.ok(g.saturation >= 0.9 && g.saturation <= 1.2, id)
  assert.ok(g.contrast >= 1 && g.contrast <= 1.12, id)
  assert.ok(g.vignette >= 0 && g.vignette <= 0.45, id)
  // shadows lean cool (blue over red), highlights lean warm (red over blue): teal shadows, never muddy brown
  assert.ok(g.shadow[2] > g.shadow[0], `${id} cool shadows`)
  assert.ok(g.high[0] > g.high[2], `${id} warm highlights`)
}

// the three times of day are clearly apart
const key = (g: typeof GRADES.gold) => [g.saturation, g.contrast, ...g.tint, ...g.shadow, ...g.high, g.vignette]
const apart = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0)
assert.ok(apart(key(GRADES.gold), key(GRADES.dawn)) > 0.1)
assert.ok(apart(key(GRADES.gold), key(GRADES.dusk)) > 0.1)
assert.ok(apart(key(GRADES.dawn), key(GRADES.dusk)) > 0.1)
// dusk is the coolest overall tint, gold the warmest
assert.ok(GRADES.dusk.tint[2] > GRADES.gold.tint[2] && GRADES.gold.tint[0] > GRADES.dusk.tint[0])

// rain dulls colour and flattens the split; a map override wins over the time of day
const wet = gradeFor('gold', 'rain')
assert.ok(wet.tint[2] / wet.tint[0] > GRADES.gold.tint[2] / GRADES.gold.tint[0], 'rain is cooler')
const mist = gradeFor('gold', 'mist')
assert.ok(mist.contrast < GRADES.gold.contrast && mist.saturation < GRADES.gold.saturation, 'mist is soft')
assert.ok(wet.saturation < GRADES.gold.saturation)
assert.ok(Math.abs(wet.high[2] - 1) < Math.abs(GRADES.gold.high[2] - 1))
assert.equal(gradeFor('dusk', 'clear', { vignette: 0.1 }).vignette, 0.1)
assert.deepEqual(gradeFor('dawn'), GRADES.dawn)
assert.notEqual(gradeFor('dawn'), GRADES.dawn, 'a copy, never the table itself')

// the identity table returns its input, at the corners and in the middle
const id = makeLut(LUT_SIZE)
assert.equal(id.length, LUT_SIZE ** 3 * 4)
const at = (r: number, g: number, b: number) => (r + g * LUT_SIZE + b * LUT_SIZE * LUT_SIZE) * 4
assert.deepEqual([...id.slice(at(0, 0, 0), at(0, 0, 0) + 4)], [0, 0, 0, 255])
assert.deepEqual([...id.slice(at(15, 15, 15), at(15, 15, 15) + 4)], [255, 255, 255, 255])
assert.deepEqual([...id.slice(at(15, 0, 0), at(15, 0, 0) + 3)], [255, 0, 0])
assert.deepEqual([...id.slice(at(0, 15, 0), at(0, 15, 0) + 3)], [0, 255, 0])
assert.deepEqual([...id.slice(at(0, 0, 15), at(0, 0, 15) + 3)], [0, 0, 255])
// a table made from a colour function holds that function, clamped
const warm = makeLut(4, (r, g, b) => [r * 1.5, g, b * 0.5])
assert.equal(warm[(3 + 3 * 4 + 3 * 16) * 4], 255)
assert.equal(warm[(3 + 3 * 4 + 3 * 16) * 4 + 2], 128)
// the shader's lookup lands on cell centres
assert.ok(Math.abs(lutCoord(0, 16) - 0.5 / 16) < 1e-9)
assert.ok(Math.abs(lutCoord(1, 16) - 15.5 / 16) < 1e-9)

console.log('grade tests passed')
