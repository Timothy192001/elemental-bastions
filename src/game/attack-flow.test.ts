import assert from 'node:assert/strict'
import { FLOW, cutHit, settleAt, strikeWarp } from './attack-flow.ts'
import { KATA_HIT } from './move-anim.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

// the strike stays where it was, the ends too
for (const h of [0.2, 0.35, 0.5, 0.7]) {
  assert.ok(near(strikeWarp(0, h), 0))
  assert.ok(near(strikeWarp(h, h), h))
  assert.ok(near(strikeWarp(1, h), 1))
  // always rising, no jump in pace at the strike
  let last = -1
  for (let i = 0; i <= 400; i++) {
    const v = strikeWarp(i / 400, h)
    assert.ok(v >= last - 1e-9, `rising at ${i / 400} (h ${h})`)
    last = v
  }
  const d = 1e-4
  const before = (strikeWarp(h, h) - strikeWarp(h - d, h)) / d
  const after = (strikeWarp(h + d, h) - strikeWarp(h, h)) / d
  assert.ok(near(before, after, 1e-2), `smooth through the strike ${before} ${after}`)
  assert.ok(near(before, 1 + FLOW.warp, 1e-2), 'faster at the strike')
  // slower at both ends
  assert.ok(near(strikeWarp(d, h) / d, 1 - FLOW.warp, 1e-2))
  assert.ok(near((1 - strikeWarp(1 - d, h)) / d, 1 - FLOW.warp, 1e-2))
}
// a strike right at the start or end: played evenly
assert.equal(strikeWarp(0.3, 0.05), 0.3)
assert.equal(strikeWarp(0.3, 0.95), 0.3)

// the follow-through rises fast and is gone in under half a second
assert.equal(settleAt(-0.01), 0)
assert.ok(near(settleAt(FLOW.leanRise), 1))
assert.ok(settleAt(0.2) > 0 && settleAt(0.2) < 1)
assert.equal(settleAt(0.5), 0)

// the combo windows
assert.ok(near(cutHit('Kata_Punch', 0, 0.48, KATA_HIT), 0.23))
assert.ok(near(cutHit('Kata_FrontKick', 0, 0.65, KATA_HIT), KATA_HIT.Kata_FrontKick))
assert.equal(cutHit('Nope', 0, 1, KATA_HIT), -1)
assert.equal(cutHit('Kata_Punch', 0.3, 0.6, KATA_HIT), -1)

console.log('attack-flow ok')
