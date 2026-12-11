import assert from 'node:assert/strict'
import { BIRDS, FAR_BATTLE, startleK } from './life.ts'

assert.equal(startleK(-1), 0)
assert.equal(startleK(0), 0)
assert.ok(startleK(BIRDS.startle.rise) > 0.99)
assert.ok(startleK(BIRDS.startle.time * 0.3) > 0.99)
assert.equal(startleK(BIRDS.startle.time + 0.1), 0)
// it eases back down, never jumps
let last = startleK(BIRDS.startle.rise)
for (let t = BIRDS.startle.rise; t <= BIRDS.startle.time; t += 0.05) {
  const k = startleK(t)
  assert.ok(k <= last + 1e-9 && last - k < 0.06)
  last = k
}
// flocks are over the field
for (const [x, z] of BIRDS.flocks) assert.ok(Math.abs(x) < 0.6 && Math.abs(z) < 0.6)
assert.ok(FAR_BATTLE.colors.length === 4)
console.log('life tests passed')
