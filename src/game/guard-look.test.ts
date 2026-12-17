// Tests for guard-look.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { GUARD_LOOK, guardFlash, guardLevel, slabRise, slabSpot } from './guard-look.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

// rises in `rise` s, falls in `fall` s, never past 0..1
let k = 0
for (let t = 0; t < GUARD_LOOK.rise - 1e-9; t += 0.01) k = guardLevel(k, true, 0.01)
assert.ok(k > 0.9 && k <= 1)
k = guardLevel(k, true, 1)
assert.equal(k, 1)
k = guardLevel(k, false, GUARD_LOOK.fall / 2)
assert.ok(near(k, 0.5))
assert.equal(guardLevel(k, false, 5), 0)

// the slabs span the arc symmetrically in front, the middle one dead ahead
const s = [0, 1, 2].map((i) => slabSpot(i))
assert.ok(near(s[1].x, 0) && near(s[1].z, GUARD_LOOK.reach))
assert.ok(near(s[0].x, -s[2].x) && s[0].x < 0)
for (const p of s) assert.ok(near(Math.hypot(p.x, p.z), GUARD_LOOK.reach))
// wider slabs (a one-on-one) stand further out at the same angles, so they overlap no more than before
const wideS = [0, 1, 2].map((i) => slabSpot(i, GUARD_LOOK.slabs, GUARD_LOOK.reach * 1.2))
for (let i = 0; i < 3; i++) {
  assert.ok(near(wideS[i].yaw, s[i].yaw))
  assert.ok(near(wideS[i].x, s[i].x * 1.2) && near(wideS[i].z, s[i].z * 1.2))
}

// the middle slab leads, all are fully up at level 1 and down at 0, and rising never goes backward
assert.ok(slabRise(0.3, 1) > slabRise(0.3, 0))
for (const i of [0, 1, 2]) {
  assert.equal(slabRise(0, i), 0)
  assert.equal(slabRise(1, i), 1)
  let last = 0
  for (let l = 0; l <= 1; l += 0.05) {
    const r = slabRise(l, i)
    assert.ok(r >= last - 1e-9)
    last = r
  }
}

// a blow flashes the wall, a parry brighter, gone after `flash`
assert.equal(guardFlash(0, false), 1)
assert.equal(guardFlash(0, true), GUARD_LOOK.parry)
assert.equal(guardFlash(GUARD_LOOK.flash, false), 0)
assert.equal(guardFlash(-1, false), 0)

console.log('guard-look tests passed')
