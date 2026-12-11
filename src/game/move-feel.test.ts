import assert from 'node:assert/strict'
import { MOVE } from './move.ts'
import { MOVE_FEEL, SLOPE_SPEED, feelReport, measureFeel, slopeSpeedK } from './move-feel.ts'

// the table is sane: every range is low..high and non-negative, the sprint is faster than the run
for (const [k, [lo, hi]] of Object.entries(MOVE_FEEL.target)) {
  assert.ok(lo >= 0 && lo < hi, `${k}: ${lo}..${hi}`)
}
assert.ok(MOVE_FEEL.sprint > 1 && MOVE_FEEL.sprint < 2)

// the measurement follows move.ts's own numbers
const n = measureFeel(6.5)
// (Step 34: the run is reached in MOVE.runRamp whatever the speed; a sprint stop skids over about MOVE.stopTime)
assert.ok(Math.abs(n.fullRun - Math.min(MOVE.runRamp, 6.5 / MOVE.groundAccel) * 0.98) < 0.02, `full run ${n.fullRun}`)
const sprint = 6.5 * MOVE_FEEL.sprint
const brake = Math.min(MOVE.groundDecel, Math.max(MOVE.stopMin, sprint / MOVE.stopTime))
assert.ok(Math.abs(n.stopSprint - sprint / brake) < 0.02, `stop ${n.stopSprint}`)
// Step 34 lands every element's start, stop and turn in range
for (const speed of [6.5, 7.3, 7.5, 8.6]) {
  const r = feelReport(measureFeel(speed))
  for (const k of ['fullRun', 'fullSprint', 'stopSprint', 'stopSprintDist', 'turn180']) assert.equal(r[k].verdict, 'ok', `${speed} m/s ${k} ${r[k].value}`)
}
// a standing jump: v^2 / 2g (the crouch adds no height)
assert.ok(Math.abs(n.jumpHeight - (MOVE.jumpSpeed * MOVE.jumpSpeed) / (2 * MOVE.gravity)) < 0.05, `jump ${n.jumpHeight}`)
assert.ok(n.airTime > n.jumpHeight / MOVE.jumpSpeed, 'up and down')
assert.ok(n.dashDist > 3 && n.rollDist > 2 && n.sidestepDist > 0.5)
// the same in, the same out
assert.deepEqual(measureFeel(6.5), n)
// every target has a measured number and a verdict
const r = feelReport(n)
for (const k of Object.keys(MOVE_FEEL.target)) if (k !== 'footSlide') assert.ok(r[k], `measured ${k}`)

// Step 35.2: ±15% at 20 degrees, flat unchanged, capped on cliffs, uphill always slower than downhill
const t20 = Math.tan((20 * Math.PI) / 180)
assert.equal(slopeSpeedK(0), 1)
assert.ok(Math.abs(slopeSpeedK(t20) - 0.85) < 1e-9)
assert.ok(Math.abs(slopeSpeedK(-t20) - 1.15) < 1e-9)
assert.equal(slopeSpeedK(50), 1 - SLOPE_SPEED.cap)
assert.equal(slopeSpeedK(-50), 1 + SLOPE_SPEED.cap)
assert.equal(slopeSpeedK(NaN), 1)
for (const r of [0.05, 0.2, 0.5]) assert.ok(slopeSpeedK(r) < slopeSpeedK(-r))

console.log('move-feel tests passed')
