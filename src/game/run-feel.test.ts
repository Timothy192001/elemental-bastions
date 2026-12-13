import assert from 'node:assert/strict'
import { RUN_FEEL, chestLift, followMean, gaitWeight, hipShift, maxRise, untwist, wrapAngle } from './run-feel.ts'

// no change at a walk, full at a jog
assert.equal(gaitWeight(1.4), 0)
assert.equal(gaitWeight(0), 0)
assert.equal(gaitWeight(4.6), 1)
assert.ok(gaitWeight(2.5) > 0 && gaitWeight(2.5) < 1)

// the jog measured in the hand-lab: hips 0.709-0.956 m round 0.84. With the rule they stay within 6-11 cm.
const mean = 0.84
const lo = 0.709 + hipShift(0.709, mean, 1)
const hi = 0.956 + hipShift(0.956, mean, 1)
assert.ok(hi - lo > 0.06 && hi - lo < 0.11, `hip travel ${hi - lo}`)
assert.ok(lo > 0.709 && hi < 0.956)
// nothing moves at the middle or at a walk
assert.equal(hipShift(mean, mean, 1), 0)
assert.equal(hipShift(0.7, mean, 0), 0)
// never past the cap
assert.ok(Math.abs(hipShift(0.2, mean, 1)) <= RUN_FEEL.maxShift)

// the middle follows slowly: one frame barely moves it, two seconds nearly reach
assert.ok(Math.abs(followMean(0.8, 0.9, 1 / 60) - 0.8) < 0.01)
let m = 0.8
for (let i = 0; i < 120; i++) m = followMean(m, 0.9, 1 / 60)
assert.ok(Math.abs(m - 0.9) < 0.01)

// a leg never over-stretches: hip straight above the ankle with 10 cm slack allows ~8.5 cm
const r = maxRise(0, 0.9, 0, 0, 0.1, 0, 0.9)
assert.ok(Math.abs(r - (0.9 * RUN_FEEL.reach - 0.8)) < 1e-9)
// a leg already straight cannot rise; one reaching sideways past its length gets 0
assert.ok(maxRise(0, 0.9, 0, 0, 0, 0, 0.9) < 0)
assert.equal(maxRise(0, 0.9, 0, 1, 0.9, 0, 0.9), 0)

// twist: keep the configured share
assert.ok(Math.abs(untwist(0.6, 1) + 0.6 * (1 - RUN_FEEL.twistKeep)) < 1e-12)
assert.equal(untwist(0.6, 0), -0)
assert.ok(Math.abs(wrapAngle(3 * Math.PI) - Math.PI) < 1e-9 || Math.abs(wrapAngle(3 * Math.PI) + Math.PI) < 1e-9)

// chest: the sprint is lifted most
assert.ok(chestLift(0, 1) > chestLift(1, 0))
assert.equal(chestLift(0, 0), 0)

console.log('run-feel tests passed')
