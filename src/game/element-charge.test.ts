// Tests for element-charge.ts and the charge in move.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { CHARGE, botCharges, chargeShove, inPath, pathDist } from './element-charge.ts'
import { MOVE, isCharging, isInvulnerable, isSliding, makeMoveState, stepMove, type MoveIntent } from './move.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e
const DT = 1 / 120

// the charge in move.ts: a dodge at a sprint with `charge` drives ~6.5 m in chargeTime, then ends
{
  const s = makeMoveState()
  s.vx = 0
  s.vz = 8
  const base: MoveIntent = { wantX: 0, wantZ: 8, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  stepMove(s, { ...base, dodge: true, slide: true, charge: true }, DT)
  assert.ok(isCharging(s), 'charging')
  let z = 0
  let t = 0
  let iframes = false
  while (isSliding(s) && t < 2) {
    z += s.vz * DT
    t += DT
    if (isInvulnerable(s)) iframes = true
    stepMove(s, base, DT)
  }
  assert.ok(Math.abs(t - MOVE.chargeTime) < 0.02, `lasts its time ${t}`)
  const want = MOVE.chargeSpeed * MOVE.chargeTime - 0.5 * MOVE.chargeDecel * MOVE.chargeTime ** 2
  assert.ok(Math.abs(z - want) < 0.3, `distance ${z.toFixed(2)} ~ ${want.toFixed(2)}`)
  assert.ok(z > 5.5, 'a real distance')
  assert.ok(iframes, 'the slide window of i-frames is kept')
  assert.ok(!s.charging)
}
// without `charge` it is the old slide (still slows to a stop)
{
  const s = makeMoveState()
  s.vz = 8
  stepMove(s, { wantX: 0, wantZ: 8, jump: false, dodge: true, slide: true, faceX: 0, faceZ: 1 }, DT)
  assert.ok(isSliding(s) && !isCharging(s))
}

// the path: a foe beside the line within reach is in the way, one further off is not
assert.ok(near(pathDist(1, 5, 0, 0, 0, 10), 1))
assert.ok(near(pathDist(0, -2, 0, 0, 0, 10), 2), 'behind the start: distance to the start')
assert.ok(inPath(1, 5, 0.4, 0, 0, 0, 10))
assert.ok(!inPath(CHARGE.r + 0.6, 5, 0.4, 0, 0, 0, 10))

// the shove: off to the side the foe stands on, and along the run
{
  const right = chargeShove('earth', 0, 1, 0.5, 2) // running +z: a foe at +x
  const left = chargeShove('earth', 0, 1, -0.5, 2)
  assert.ok(right.vz > 0 && left.vz > 0, 'pushed along the run')
  assert.ok(Math.sign(right.vx) !== Math.sign(left.vx), 'each to its own side')
  const H = CHARGE.hit.earth
  assert.ok(near(Math.hypot(right.vx, right.vz), Math.hypot(H.aside, H.ahead)))
  // straight ahead still goes somewhere sideways
  assert.ok(Math.abs(chargeShove('air', 1, 0, 2, 0).vz) > 0)
}

// each element feels different; earth hits hardest, air throws furthest
const H = CHARGE.hit
assert.ok(H.earth.damage > H.air.damage && H.earth.stun >= H.fire.stun)
assert.ok(H.air.aside > H.earth.aside)
assert.ok(H.fire.burn > 0 && H.water.slow > 0)
for (const el of ['fire', 'water', 'earth', 'air'] as const) assert.ok(H[el].stun >= 0.8, 'disarms')

// bots: only within their band, after the cool-down, at their chance
assert.ok(botCharges(5, 0, 0.1))
assert.ok(!botCharges(5, 0.5, 0.1))
assert.ok(!botCharges(2, 0, 0.1))
assert.ok(!botCharges(12, 0, 0.1))
assert.ok(!botCharges(5, 0, 0.9))

console.log('element-charge tests passed')
