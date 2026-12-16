import assert from 'node:assert/strict'
import { BLEND, CARRY, FLOW, carryStep, cutHit, handOver, settleAt, springTo, strikeWarp } from './attack-flow.ts'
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


// blends between moves
{
  assert.equal(handOver(0), 0)
  assert.equal(handOver(BLEND.cross), 1)
  assert.equal(handOver(-1), 0)
  assert.ok(Math.abs(handOver(BLEND.cross / 2) - 0.5) < 1e-9)
  // eases in: the first frame takes almost nothing (no pop)
  assert.ok(handOver(1 / 60) < 0.03)
  // the spring: leaves at rest (a small first step), settles, never overshoots
  let [x, v] = [0, 0]
  const first = springTo(0, 0, 1, BLEND.inRate, 1 / 60)[0]
  assert.ok(first < 0.05, `first step ${first}`)
  let peak = 0
  for (let i = 0; i < 60; i++) {
    ;[x, v] = springTo(x, v, 1, BLEND.inRate, 1 / 60)
    peak = Math.max(peak, x)
  }
  assert.ok(x > 0.999 && peak <= 1 + 1e-9)
  // same result in one big step as in many small ones
  let [a, av] = [0, 0]
  for (let i = 0; i < 10; i++) [a, av] = springTo(a, av, 1, 10, 0.01)
  const [b] = springTo(0, 0, 1, 10, 0.1)
  assert.ok(Math.abs(a - b) < 1e-9)
  // reaches 95% about when the rule of thumb says
  let [y, yv] = [0, 0]
  let t = 0
  while (y < 0.95) {
    ;[y, yv] = springTo(y, yv, 1, BLEND.inRate, 1 / 240)
    t += 1 / 240
  }
  assert.ok(Math.abs(t - 4.74 / BLEND.inRate) < 0.02, `95% at ${t}`)
}

// carrying a step into the next move
{
  assert.deepEqual(carryStep(0, 0.65), [0, 0.65])
  assert.deepEqual(carryStep(0.1, -0.3), [0, 0]) // a backward step is not carried at all
  assert.deepEqual(carryStep(0, 2), [0, CARRY.ahead])
  assert.deepEqual(carryStep(1, 0.5), [CARRY.side, 0.5])
  assert.deepEqual(carryStep(0.01, 0.02), [0, 0])
  // the carried step eases out within a second, without overshooting back
  let [g, gv] = [1, 0]
  let low = 1
  for (let i = 0; i < 60; i++) {
    ;[g, gv] = springTo(g, gv, 0, CARRY.rate, 1 / 60)
    low = Math.min(low, g)
  }
  assert.ok(g < 0.06 && low >= -1e-9, `left ${g}`)
}

console.log('attack-flow ok')
