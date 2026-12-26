import assert from 'node:assert/strict'
import { TURN_BY_SPEED, yawRate, YAW_EASE, animInterval, easeYaw, wrapAngle } from './smooth.ts'

// no time, no change
assert.equal(easeYaw(0.3, 2, 0, YAW_EASE.bot), 0.3)
// moves towards the target, never past it
let y = 0
for (let i = 0; i < 6; i++) {
  const n = easeYaw(y, 1.5, 1 / 30, YAW_EASE.bot)
  assert.ok(n > y && n <= 1.5)
  y = n
}
// mostly there after a quarter of a second at the bot rate
y = 0
for (let i = 0; i < 8; i++) y = easeYaw(y, 1.5, 1 / 30, YAW_EASE.bot)
assert.ok(y > 1.5 * 0.9, `bot turn ${y}`)
// the short way round across +-PI
const a = easeYaw(3.0, -3.0, 1 / 30, YAW_EASE.bot)
assert.ok(a > 3.0 || a < -3.0, `short way ${a}`)
assert.ok(Math.abs(wrapAngle(a - 3.0)) < 0.3)
// frame-rate independent: two half steps equal one full step
const one = easeYaw(0, 1, 1 / 30, 12)
const two = easeYaw(easeYaw(0, 1, 1 / 60, 12), 1, 1 / 60, 12)
assert.ok(Math.abs(one - two) < 1e-9)
// the player catches up faster than a bot
assert.ok(easeYaw(0, 1, 1 / 30, YAW_EASE.player) > easeYaw(0, 1, 1 / 30, YAW_EASE.bot))
// Reversals share the same turn limit in the city and on the field.
for (const rate of [YAW_EASE.player, YAW_EASE.bot]) {
  const step = easeYaw(0, Math.PI, 1 / 60, rate)
  assert.ok(step > 0 && step < 0.24)
  const split = easeYaw(step, Math.PI, 1 / 60, rate)
  assert.ok(Math.abs(split - easeYaw(0, Math.PI, 1 / 30, rate)) < 1e-9)
}
// animation steps: every frame close, no slower than 20 a second in view
assert.equal(animInterval(10, true), 0)
assert.ok(animInterval(30, true) <= 1 / 30)
assert.ok(animInterval(80, true) <= 1 / 20)
assert.equal(animInterval(10, false), 1 / 6)
// Step 34.2: slower turning at speed, never faster than standing, never under fastK
assert.equal(yawRate(20, 0), 20)
assert.equal(yawRate(20, TURN_BY_SPEED.slowBelow), 20)
assert.ok(Math.abs(yawRate(20, 50) - 20 * TURN_BY_SPEED.fastK) < 1e-9)
assert.ok(yawRate(20, 5) < 20 && yawRate(20, 5) > yawRate(20, 8))
console.log('smooth tests passed')
