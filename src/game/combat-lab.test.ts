import assert from 'node:assert/strict'
import { LAB, crossed, dummyPlan, makePress, normalizeBehaviour, pressesAt, prunePresses } from './combat-lab.ts'

// behaviours
assert.equal(normalizeBehaviour('block'), 'block')
assert.equal(normalizeBehaviour('dance'), 'stand')
assert.equal(dummyPlan('stand', 0, 10).attack, false)
assert.equal(dummyPlan('block', 0, 0.1).block, true)
assert.equal(dummyPlan('bot', 0, 0.1).bot, true)

// beats: attack2s at 1, 3, 5 ...; each counted once however the ticks fall
assert.equal(crossed(0.9, 1.0, 1, 2), true)
assert.equal(crossed(1.0, 1.1, 1, 2), false)
assert.equal(crossed(2.95, 3.01, 1, 2), true)
let swings = 0
let perils = 0
for (let t = 0; t < 10.001; t += 1 / 30) {
  if (dummyPlan('attack2s', t, t + 1 / 30).attack) swings++
  const pl = dummyPlan('peril5s', t, t + 1 / 30)
  if (pl.attack) {
    perils++
    assert.equal(pl.peril, true)
  }
}
assert.equal(swings, 5, 'attack2s: 1, 3, 5, 7, 9')
assert.equal(perils, 2, 'peril5s: 1, 6')

// scripted presses
const list = [makePress('light', 1), makePress('block', 2), makePress('dodge', 3)]
assert.equal(list[1].hold, LAB.blockHold)
assert.equal(pressesAt(list, 0.5).held.size, 0)
assert.ok(pressesAt(list, 1).held.has('light'), 'a tap is held the tick it starts')
assert.ok(!pressesAt(list, 1.2).held.has('light'), 'and let go after')
assert.ok(pressesAt(list, 2.1).held.has('block'))
assert.ok(pressesAt(list, 2.39).held.has('block'))
assert.ok(!pressesAt(list, 2.5).held.has('block'))
assert.deepEqual(pressesAt(list, 3).edges, ['dodge'])
assert.deepEqual(pressesAt(list, 3.1).edges, [], 'an edge fires once')
// a press the ticks jumped over is still held for one tick
const late = [makePress('light', 1)]
assert.ok(pressesAt(late, 1.5).held.has('light'))
assert.equal(prunePresses(list, 5).length, 0)

console.log('combat-lab ok')
