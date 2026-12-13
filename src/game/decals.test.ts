import assert from 'node:assert/strict'
import { DECALS, decalCap, fitDecal, nextSlot } from './decals.ts'

// caps per tier: Low the fewest, High the whole pool, never below the least
assert.equal(decalCap(60, 'high'), 60)
assert.ok(decalCap(60, 'low') < decalCap(60, 'medium') && decalCap(60, 'medium') < 60)
assert.equal(decalCap(6, 'low'), DECALS.least)
assert.equal(decalCap(2, 'low'), 2, 'never more than the pool')
// oldest first, wrapping at the cap
assert.equal(nextSlot(0, 3), 1)
assert.equal(nextSlot(2, 3), 0)
assert.equal(nextSlot(5, 3), 0)
// a long fight: every slot index stays inside the cap
{
  let c = 0
  const cap = decalCap(40, 'low')
  for (let i = 0; i < 500; i++) {
    c = nextSlot(c, cap)
    assert.ok(c >= 0 && c < cap)
  }
}

const open = () => Infinity
// flat ground: laid as asked
assert.equal(fitDecal(0, 0, 3, 3, () => 0, open), 1)
// an even slope: still lies flat on it
assert.equal(fitDecal(0, 0, 3, 3, (x, z) => 0.3 * x + 0.1 * z, open), 1)
// a sharp bump under it: shrinks until the ground stays near its plane
{
  const bump = (x: number, z: number) => Math.max(0, 1 - Math.hypot(x - 1.2, z)) * 1.5
  const k = fitDecal(0, 0, 3, 3, bump, open)
  assert.ok(k < 1, 'shrinks over a bump')
}
// a ridge top (the ground bends away both sides): shrinks
assert.ok(fitDecal(0, 0, 4, 4, (x) => -0.6 * Math.abs(x), open) < 1)
// a wall 0.9 m from the middle: the mark stays within it
{
  const k = fitDecal(0, 0, 3, 3, () => 0, () => 0.9)
  assert.ok(k * 3 <= 1.8 + 1e-9 && k > 0)
}
// inside a wall: not laid
assert.equal(fitDecal(0, 0, 3, 3, () => 0, () => 0), 0)
// tiny leftovers are left out
assert.equal(fitDecal(0, 0, 0.3, 0.3, () => 0, open), 0)

console.log('decals tests passed')
