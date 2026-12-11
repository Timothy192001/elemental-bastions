import assert from 'node:assert/strict'
import { MOVE } from './move.ts'
import { MOVE_FEEL, feelReport, measureFeel } from './move-feel.ts'

// the table is sane: every range is low..high and non-negative, the sprint is faster than the run
for (const [k, [lo, hi]] of Object.entries(MOVE_FEEL.target)) {
  assert.ok(lo >= 0 && lo < hi, `${k}: ${lo}..${hi}`)
}
assert.ok(MOVE_FEEL.sprint > 1 && MOVE_FEEL.sprint < 2)

// the measurement follows move.ts's own numbers
const n = measureFeel(6.5)
assert.ok(Math.abs(n.fullRun - (6.5 * 0.98) / MOVE.groundAccel) < 0.02, `full run ${n.fullRun}`)
assert.ok(Math.abs(n.stopSprint - (6.5 * MOVE_FEEL.sprint - 0.1) / MOVE.groundDecel) < 0.02, `stop ${n.stopSprint}`)
// a standing jump: v^2 / 2g (the crouch adds no height)
assert.ok(Math.abs(n.jumpHeight - (MOVE.jumpSpeed * MOVE.jumpSpeed) / (2 * MOVE.gravity)) < 0.05, `jump ${n.jumpHeight}`)
assert.ok(n.airTime > n.jumpHeight / MOVE.jumpSpeed, 'up and down')
assert.ok(n.dashDist > 3 && n.rollDist > 2 && n.sidestepDist > 0.5)
// the same in, the same out
assert.deepEqual(measureFeel(6.5), n)
// every target has a measured number and a verdict
const r = feelReport(n)
for (const k of Object.keys(MOVE_FEEL.target)) if (k !== 'footSlide') assert.ok(r[k], `measured ${k}`)

console.log('move-feel tests passed')
