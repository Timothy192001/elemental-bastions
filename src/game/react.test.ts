import assert from 'node:assert/strict'
import { REACT, downPhase, downTime, finishBlend, finishScale, flinch, hitSide, knocksDown } from './react.ts'

// facing +z (yaw 0): +x is the body's left
assert.equal(hitSide(0, 0, 1), 'front')
assert.equal(hitSide(0, 0, -1), 'back')
assert.equal(hitSide(0, 1, 0), 'left')
assert.equal(hitSide(0, -1, 0), 'right')
// turned to face +x, a hit from +x is in front and one from -z is on the right... the left is -z? check:
// facing +x, the body's left is (cos 90°, -sin 90°) = (0, -1)
assert.equal(hitSide(Math.PI / 2, 1, 0), 'front')
assert.equal(hitSide(Math.PI / 2, 0, -1), 'left')
assert.equal(hitSide(Math.PI / 2, 0, 1), 'right')

// a front hit leans the body back, a back hit forward; the sides tip opposite ways
assert.ok(flinch('front', 0.08).pitch < 0)
assert.ok(flinch('back', 0.08).pitch > 0)
assert.ok(flinch('left', 0.08).roll > 0)
assert.ok(flinch('right', 0.08).roll < 0)
// it settles to nothing
assert.deepEqual(flinch('front', REACT.flinch.time), { pitch: 0, roll: 0, twist: 0 })
assert.ok(Math.abs(flinch('back', REACT.flinch.time * 0.95).pitch) < 0.02)

// knockdowns: only hard, unblocked hits, and not again straight after getting up
assert.equal(knocksDown(30, false, Infinity), true)
assert.equal(knocksDown(30, true, Infinity), false)
assert.equal(knocksDown(10, false, Infinity), false)
assert.equal(knocksDown(30, false, downTime()), false)
assert.equal(knocksDown(30, false, downTime() + REACT.down.guard), true)
assert.equal(downPhase(0.1), 'fall')
assert.equal(downPhase(REACT.down.fall + 0.1), 'lie')
assert.equal(downPhase(REACT.down.fall + REACT.down.lie + 0.1), 'rise')
assert.equal(downPhase(downTime() + 0.01), 'up')
// on the floor for less than one and a half seconds
assert.ok(downTime() < 1.6)

// the finishing slow-motion: slow in the middle, normal at the ends, nothing with Reduce Motion
assert.equal(finishScale(0.5, false), REACT.finish.scale)
assert.equal(finishScale(REACT.finish.time, false), 1)
assert.equal(finishScale(0.5, true), 1)
assert.ok(finishScale(REACT.finish.time - 0.05, false) > REACT.finish.scale)
assert.equal(finishBlend(0.5, false), 1)
assert.equal(finishBlend(0.5, true), 0)
console.log('react tests passed')
import { downTilt } from './react.ts'
assert.equal(downTilt(-1), 0)
assert.equal(downTilt(REACT.down.fall + 0.01), 1.25)
assert.ok(Math.abs(downTilt(downTime())) < 1e-9)
assert.ok(downTilt(0.1) < downTilt(0.3))
console.log('react tilt tests passed')

// Step 26.1: the squash on a big hit
import { HIT_SQUASH, squashAt, squashScale } from './react.ts'
{
  const mid = HIT_SQUASH.time / 2
  assert.equal(squashAt(mid, HIT_SQUASH.minWeight - 0.01, false), 0, 'light hits do not squash')
  assert.equal(squashAt(mid, 1, true), 0, 'never with Reduce Motion')
  assert.equal(squashAt(HIT_SQUASH.time, 1, false), 0, 'over after its time')
  assert.equal(squashAt(0, 1, false), 0, 'starts from nothing (no pop)')
  const peak = squashAt(mid, 1, false)
  assert.ok(Math.abs(peak - HIT_SQUASH.amount) < 1e-9, 'peaks at the amount halfway')
  assert.ok(squashAt(mid, 0.5, false) < peak, 'a lighter big hit squashes less')
  assert.ok(squashAt(mid, 3, false) <= HIT_SQUASH.amount + 1e-9, 'capped')
  const [w, h] = squashScale(peak)
  assert.ok(h < 1 && w > 1, 'shorter and wider')
  assert.ok(Math.abs(w * w * h - 1) < 0.02, 'volume about the same')
}
console.log('react squash ok')
