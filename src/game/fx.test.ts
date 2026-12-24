import assert from 'node:assert/strict'
import { VfxPool } from './vfx-pool.ts'
import { SOFT, groundFade } from './fx.ts'

// Step 57: the ground fade is 0 at the ground, 1 well above it, and never under its minimum height
assert.equal(groundFade(0, 1), 0)
assert.equal(groundFade(-1, 1), 0)
assert.equal(groundFade(5, 1), 1)
assert.ok(groundFade(SOFT.minFade * 0.5, 0.01) > 0.4 && groundFade(SOFT.minFade * 0.5, 0.01) < 0.6)
assert.ok(groundFade(0.2, 2) < groundFade(0.2, 0.5), 'a big puff fades over more height')

// Step 58's flipbook atlas gave way to main's particle atlas (element look pass) at the merge.

// Expiry can punch a hole anywhere in a batch. Overflow must recycle the
// oldest record, preserve draw order and never create a new record.
const pool = new VfxPool(4, () => ({ birth: -1 }))
const initial = new Set(pool.slots)
for (let i = 0; i < 1000; i++) {
  pool.acquire().birth = i
  if (i % 5 === 0 && pool.length > 2) pool.release(1)
  assert.equal(new Set(pool.slots).size, 4)
  assert.ok(pool.slots.every(record => initial.has(record)))
  for (let j = 1; j < pool.length; j++) assert.ok(pool.slots[j - 1].birth < pool.slots[j].birth)
}
pool.length = 0
for (let i = 0; i < 5; i++) pool.acquire(2).birth = i
assert.equal(pool.length, 2)
assert.deepEqual(pool.slots.slice(0, 2).map(v => v.birth), [3, 4])

console.log('fx tests passed')
