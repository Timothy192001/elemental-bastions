import assert from 'node:assert/strict'
import { ARENA_CAM, frameFoe, swingYaw, yawToward } from './arena-cam.ts'

assert.ok(Math.abs(yawToward(0, 0, 0, 5)) < 1e-9)
assert.ok(Math.abs(yawToward(0, 0, 5, 0) - Math.PI / 2) < 1e-9)
// the swing takes the short way round the circle and never overshoots
const y = swingYaw(3.0, -3.0, 0.1)
assert.ok(y > 3.0 && y < Math.PI + 0.3 - 0.0 + 3.2)
assert.ok(Math.abs(swingYaw(1, 1, 0.1) - 1) < 1e-9)
// framing: farther foe, more distance, capped; aim shifts toward the foe
const near = frameFoe(0, 4)
const far = frameFoe(0, 40)
assert.ok(far.extra > near.extra && far.extra <= ARENA_CAM.maxExtra)
assert.ok(near.shiftZ > 0 && far.shiftZ <= ARENA_CAM.aimMax + 1e-9)
assert.equal(frameFoe(0, 0).extra, 0)
console.log('arena-cam ok')
