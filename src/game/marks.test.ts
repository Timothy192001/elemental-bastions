import assert from 'node:assert/strict'
import { MARKS, clearMarks, fadeMarks, markHit, markOf, newMarks } from './marks.ts'

assert.equal(markOf('fire'), 'scorch')
assert.equal(markOf('water'), 'damp')
assert.equal(markOf('earth'), 'dust')
assert.equal(markOf('air'), null)

// a hit marks; a bigger hit marks more; Air marks nothing
const m = newMarks()
markHit(m, 'fire', 0.02)
assert.ok(Math.abs(m.scorch - MARKS.min) < 1e-9, 'small hits still show')
const big = newMarks()
markHit(big, 'fire', 0.3)
assert.ok(big.scorch > m.scorch)
markHit(m, 'air', 0.5)
assert.deepEqual([m.damp, m.dust], [0, 0])

// marks build up over a fight but never pass the cap
const fight = newMarks()
for (let i = 0; i < 60; i++) {
  markHit(fight, 'water', 0.1)
  fadeMarks(fight, 0.5)
}
assert.ok(fight.damp > 0.5 && fight.damp <= MARKS.cap)

// and fade: half in the half-life, the same at any frame rate, gone in the end
const a = newMarks()
markHit(a, 'earth', 0.4)
const start = a.dust
fadeMarks(a, MARKS.half.dust)
assert.ok(Math.abs(a.dust - start / 2) < 1e-9)
const b = newMarks()
markHit(b, 'earth', 0.4)
for (let i = 0; i < 60; i++) fadeMarks(b, MARKS.half.dust / 60)
assert.ok(Math.abs(b.dust - start / 2) < 1e-9, 'frame-rate independent')
fadeMarks(b, 3600)
assert.equal(b.dust, 0)
fadeMarks(b, -1)
markHit(b, 'fire', 0.2)
clearMarks(b)
assert.deepEqual(b, newMarks())

console.log('marks tests passed')
