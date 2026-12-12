import assert from 'node:assert/strict'
import { DROP, canDrop, dropHeight, dropPhase, dropSpin, dropTime } from './drop.ts'

// the window, the reach, both in the air
assert.equal(canDrop(0.3, true, true, 1.5, 0.5), true)
assert.equal(canDrop(0.7, true, true, 1.5, 0.5), false)
assert.equal(canDrop(0.3, false, true, 1.5, 0.5), false)
assert.equal(canDrop(0.3, true, false, 1.5, 0.5), false)
assert.equal(canDrop(0.3, true, true, 4, 0.5), false)
assert.equal(canDrop(0.3, true, true, 1, 4), false)
assert.equal(canDrop(-0.1, true, true, 1, 0), false)

// phases in order, ending at dropTime
assert.equal(dropPhase(0), 'grab')
assert.equal(dropPhase(DROP.grab + 0.01), 'spin')
assert.equal(dropPhase(DROP.grab + DROP.spin + 0.01), 'slam')
assert.equal(dropPhase(dropTime()), 'done')

// height: starts where it was, rises in the spin, ends on the ground; spin grows to its turns
assert.equal(dropHeight(0, 2), 2)
assert.ok(dropHeight(DROP.grab + DROP.spin * 0.99, 2) > 2.7)
assert.equal(dropHeight(dropTime(), 2), 0)
let last = 99
for (let t = DROP.grab + DROP.spin; t <= dropTime(); t += 0.02) {
  const h = dropHeight(t, 2)
  assert.ok(h <= last + 1e-9)
  last = h
}
assert.equal(dropSpin(0), 0)
assert.ok(Math.abs(dropSpin(dropTime()) - DROP.turns * Math.PI * 2) < 1e-9)

console.log('drop tests passed')
