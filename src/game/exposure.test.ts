import assert from 'node:assert/strict'
import { EYE, TONE, TONE_CURVES, easeExposure, eyeTarget, insideCity, isToneCurve } from './exposure.ts'

const city = [{ x: 100, z: 0 }]

// inside the walls is enclosed, the open field is not, and the wall line is in between
assert.equal(insideCity(100, 0, city), 1)
assert.equal(insideCity(0, 0, city), 0)
const wall = insideCity(100 + 40, 0, city)
assert.ok(wall > 0 && wall < 1, 'smooth across the wall')
assert.equal(insideCity(0, 0, []), 0)

// the target is the time of day's exposure in the open, lifted inside a city, never past the clamp
for (const curve of TONE_CURVES) {
  const open = eyeTarget(1, curve, 0)
  assert.ok(Math.abs(open - TONE.exposure[curve]) < 1e-9)
  const inside = eyeTarget(1, curve, 1)
  assert.ok(inside > open, 'brighter inside')
  assert.ok(inside <= open * (1 + EYE.clamp) + 1e-9, 'clamped')
  assert.ok(eyeTarget(1, curve, 5) <= open * (1 + EYE.clamp) + 1e-9)
}

// easing: about two thirds of the way in EYE.ease seconds, never past the target, the same at any frame rate
const a = easeExposure(1, 2, EYE.ease)
assert.ok(a > 1.6 && a < 1.66, `ease ${a}`)
assert.ok(easeExposure(1, 2, 10) <= 2)
let at30 = 1
for (let i = 0; i < 30; i++) at30 = easeExposure(at30, 2, 1 / 30)
let at60 = 1
for (let i = 0; i < 60; i++) at60 = easeExposure(at60, 2, 1 / 60)
assert.ok(Math.abs(at30 - at60) < 1e-9, 'frame-rate independent')
assert.ok(at30 > 1.85, 'mostly there after a second')
assert.equal(easeExposure(1.3, 1.3, 1 / 60), 1.3)

// no pumping: walking along the wall line back and forth moves the exposure by less than the clamp
let e = eyeTarget(1, 'aces', 0)
let lo = Infinity
let hi = -Infinity
for (let f = 0; f < 600; f++) {
  const x = 100 + 38 + Math.sin(f / 20) * 6
  e = easeExposure(e, eyeTarget(1, 'aces', insideCity(x, 0, city)), 1 / 60)
  lo = Math.min(lo, e)
  hi = Math.max(hi, e)
}
assert.ok(hi - lo < EYE.clamp, `swing ${hi - lo}`)

assert.ok(isToneCurve('agx') && !isToneCurve('filmic'))
assert.equal(TONE.pick, 'aces')

console.log('exposure tests passed')
