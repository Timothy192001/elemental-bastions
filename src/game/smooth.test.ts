import assert from 'node:assert/strict'
import { YAW_EASE, animInterval, easeYaw, wrapAngle } from './smooth.ts'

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
// animation steps: every frame close, no slower than 20 a second in view
assert.equal(animInterval(10, true), 0)
assert.ok(animInterval(30, true) <= 1 / 30)
assert.ok(animInterval(80, true) <= 1 / 20)
assert.equal(animInterval(10, false), 1 / 6)
console.log('smooth tests passed')
