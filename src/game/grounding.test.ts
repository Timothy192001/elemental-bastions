import assert from 'node:assert/strict'
import { GROUNDING, bootLook, soleShift, bridgeLength, groundBounce, hueToward, partDark, pressure, shadowOffset, type RGB } from './grounding.ts'

const { ankle, ball, boot } = GROUNDING

// Each clearance is relative to its own patch of ground, including on a step.
// Check the lower boot after lifting both by the same world-space correction.
for (const hz of [30, 60, 120]) {
  let previous = 0
  for (const [left, right] of [[-0.12, 0.04], [0.12, -0.008], [0.03, 0.06], [0.2, 0.09], [0, 0]]) {
    const shift = soleShift(left, right, true, previous, 1 / hz)
    const height = Math.min(left, right) + shift
    assert.ok(height >= 0 && height < 0.01)
    assert.equal(shift, soleShift(right, left, true, previous, 1 / hz))
    previous = shift
  }
  const landing = soleShift(-0.07, 0.1, true, 0, 1 / hz)
  assert.ok(landing >= 0.07, 'no penetration on first contact')
  const easing = soleShift(-0.065, 0.1, true, landing, 1 / hz)
  assert.ok(easing < landing && easing > soleShift(-0.065, 0.1, true, 0, 1 / hz))
  assert.equal(soleShift(0.3, 0.4, false, landing, 1 / hz), 0, 'leave a jump in the air')
  assert.ok(soleShift(-0.01, 0.4, false, 0, 1 / hz) >= 0.01, 'clear a rising slope in flight')
}

// a boot flat on the ground is as dark as it gets, crisp, and even from heel to toe
{
  const flat = bootLook(ankle, ball, 1)
  assert.ok(Math.abs(flat.heel - boot.dark) < 1e-9 && Math.abs(flat.toe - boot.dark) < 1e-9)
  assert.ok(Math.abs(flat.soft - boot.soft) < 1e-9)
  // a sole a little in the ground is no darker
  assert.equal(pressure(-0.02), 1)
}

// rolling off the toes the heel lets go first; as the boot lifts the shadow opens, fades, and is gone
{
  const off = bootLook(ankle + 0.1, ball, 1)
  assert.ok(off.heel < off.toe * 0.5, 'the heel is up')
  let last = bootLook(ankle, ball, 1)
  for (let lift = 0.03; lift <= boot.gone; lift += 0.03) {
    const now = bootLook(ankle + lift, ball + lift, 1)
    assert.ok(now.heel < last.heel && now.soft > last.soft)
    last = now
  }
  assert.equal(bootLook(ankle + boot.gone, ball + boot.gone, 1).toe, 0)
  // a bigger fighter's ankle is higher up: it still stands firmly
  assert.ok(Math.abs(bootLook(ankle * 1.3, ball * 1.3, 1.3).heel - boot.dark) < 1e-9)
}

// the bridge reaches where the sun's own shadow begins, longer for a low sun, never a streak
{
  const noon = bridgeLength(0.08, Math.sin(1.1))
  const low = bridgeLength(0.08, Math.sin(0.4))
  assert.ok(noon > 0 && low > noon && low <= GROUNDING.bridge.most)
  assert.equal(bridgeLength(0.5, 0.05), GROUNDING.bridge.most)
  assert.equal(bridgeLength(0.08, 0), 0)
}

// a body lying down darkens the ground, one standing does not
assert.ok(partDark(0.17, 0.17) > 0.6)
assert.equal(partDark(0.95, 0.17), 0)
assert.ok(partDark(0.6, 0.17) < 0.05, 'nor a crouch')

// the sun's shadow stands closer to the feet the sharper the map, and always a little off the ground
{
  const sun = Math.sin(0.7)
  assert.ok(shadowOffset(0.047, sun) < shadowOffset(0.0625, sun))
  assert.ok(shadowOffset(0.001, sun) >= 0.012 && shadowOffset(1, sun) <= 0.09)
  // (a length n along the normal buys n / sunY toward the sun, the fixed slack the rest)
  for (const texel of [0.027, 0.047, 0.0625]) {
    const needs = (texel * Math.sqrt(1 - sun * sun)) / sun
    assert.ok(shadowOffset(texel, sun) / sun + 0.03 >= needs * 1.4999, 'a texel and a half at least: no stripes')
  }
  assert.ok(shadowOffset(0.047, sun) < 1.5 * 0.047 * Math.sqrt(1 - sun * sun), 'nearer the feet than the map alone asks for')
}

// the ground throws back its own colour, more of it under a strong high sun
{
  const clay: RGB = [0.6, 0.4, 0.22]
  const sun: RGB = [1, 0.95, 0.85]
  const sky: RGB = [0.5, 0.65, 0.9]
  const day = groundBounce(clay, sun, 3, 0.8, sky, 0.9)
  const dusk = groundBounce(clay, sun, 1.5, 0.2, sky, 0.5)
  assert.ok(day[0] > day[1] && day[1] > day[2], 'warm off clay')
  for (let i = 0; i < 3; i++) assert.ok(day[i] > dusk[i] && dusk[i] > 0)
  assert.ok(day[0] < 3 * 0.6, 'never more than falls on it')
}

// the mirrored ground takes the arena's hue and keeps its own brightness
{
  const lum = (c: RGB): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
  const brown: RGB = [0.4, 0.33, 0.25]
  const green = hueToward(brown, [0.2, 0.4, 0.15], 0.65)
  assert.ok(green[1] > green[0] && Math.abs(lum(green) - lum(brown)) < 0.01)
  assert.deepEqual(hueToward(brown, [0.2, 0.4, 0.15], 0), brown)
}
console.log('grounding tests passed')
