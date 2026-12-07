import assert from 'node:assert/strict'
import { EXPRESSIONS, pickExpression } from './face-expr.ts'

const calm = { alive: true, hurt: false, stunned: false, comboStep: 0, charging: false }
assert.equal(pickExpression(calm, false), 'neutral')
assert.equal(pickExpression({ ...calm, alive: false, hurt: true }, true), 'dead')
assert.equal(pickExpression({ ...calm, hurt: true, comboStep: 3 }, true), 'wince')
assert.equal(pickExpression({ ...calm, stunned: true }, false), 'wince')
assert.equal(pickExpression({ ...calm, comboStep: 3 }, false), 'shout')
assert.equal(pickExpression(calm, true), 'shout')
assert.equal(pickExpression({ ...calm, charging: true }, false), 'effort')
assert.equal(pickExpression({ ...calm, comboStep: 2 }, false), 'effort')
assert.equal(pickExpression({ ...calm, comboStep: 1 }, false), 'neutral')

// shapes stay in safe ranges (brows only move a few mm, lids between a little wide and shut)
for (const [name, e] of Object.entries(EXPRESSIONS)) {
  assert.ok(Math.abs(e.knit) <= 0.15, name)
  assert.ok(Math.abs(e.lift) <= 0.005, name)
  assert.ok(e.narrow >= -0.3 && e.narrow <= 1, name)
}
assert.deepEqual(EXPRESSIONS.neutral, { knit: 0, lift: 0, narrow: 0 })
assert.equal(EXPRESSIONS.dead.narrow, 1)
// pain lifts the inner brow ends; effort and shouting lower them
assert.ok(EXPRESSIONS.wince.knit < 0 && EXPRESSIONS.effort.knit > 0 && EXPRESSIONS.shout.knit > 0)
console.log('face-expr tests passed')
