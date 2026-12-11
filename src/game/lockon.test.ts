import assert from 'node:assert/strict'
import { LOCK, newStance, normalizeStance, offCentre, pickTarget, shouldDrop, stepStance, switchTarget, type LockFoe } from './lockon.ts'

const foe = (id: number, x: number, z: number, more: Partial<LockFoe> = {}): LockFoe => ({ id, x, z, alive: true, hidden: false, ...more })

// camera at the origin looking +z (yaw 0); screen right is -x
assert.ok(offCentre(0, 0, 0, -3, 10) > 0, 'a foe at -x is right of centre')
assert.ok(offCentre(0, 0, 0, 3, 10) < 0)
assert.ok(Math.abs(offCentre(0, 0, 0, 0, 10)) < 1e-12)

// pick: nearest the centre, weighted by distance; not behind, not out of range, not hidden or dead
assert.equal(pickTarget([foe(1, 4, 8), foe(2, 0.3, 12)], 0, 0, 0), 2, 'the one in the middle')
assert.equal(pickTarget([foe(1, 0, 15), foe(2, 0.4, 4)], 0, 0, 0), 2, 'equal angle: the nearer')
assert.equal(pickTarget([foe(1, 0, -5)], 0, 0, 0), -1, 'behind')
assert.equal(pickTarget([foe(1, 0, LOCK.range + 1)], 0, 0, 0), -1, 'too far')
assert.equal(pickTarget([foe(1, 0, 5, { hidden: true }), foe(2, 0, 6, { alive: false })], 0, 0, 0), -1)
// turned round, the other one
assert.equal(pickTarget([foe(1, 0, 8), foe(2, 0, -8)], 0, 0, Math.PI), 2)

// switch: the next one to the right / left on screen, or stay
const row = [foe(1, 6, 10), foe(2, 0, 10), foe(3, -6, 10), foe(4, -12, 10)]
assert.equal(switchTarget(row, 2, 1, 0, 0, 0), 3, 'right of centre is -x')
assert.equal(switchTarget(row, 3, 1, 0, 0, 0), 4)
assert.equal(switchTarget(row, 2, -1, 0, 0, 0), 1)
assert.equal(switchTarget(row, 1, -1, 0, 0, 0), 1, 'nothing further left: stay')

// drop: dead, too far, hidden long enough
assert.equal(shouldDrop(foe(1, 0, 5), 0, 0, 0), false)
assert.equal(shouldDrop(foe(1, 0, 5, { alive: false }), 0, 0, 0), true)
assert.equal(shouldDrop(foe(1, 0, LOCK.drop + 1), 0, 0, 0), true)
assert.equal(shouldDrop(foe(1, 0, 5), 0, 0, LOCK.hidden), true)
assert.equal(shouldDrop(undefined, 0, 0, 0), true)

// auto stance: needs a near foe and a fight; leaves `linger` s after the last foe leaves `out` m
const s = newStance()
stepStance(s, 'auto', 4, false, false, 0.1)
assert.equal(s.on, false, 'a near foe alone is not a fight')
stepStance(s, 'auto', 4, true, false, 0.1)
assert.equal(s.on, true)
stepStance(s, 'auto', 7, false, false, 1)
assert.equal(s.on, true, 'still inside `out`')
for (let t = 0; t < LOCK.linger - 0.2; t += 0.1) stepStance(s, 'auto', 20, false, false, 0.1)
assert.equal(s.on, true, 'lingers')
for (let t = 0; t < 0.5; t += 0.1) stepStance(s, 'auto', 20, false, false, 0.1)
assert.equal(s.on, false, 'then leaves')
// manual and off
stepStance(s, 'manual', 2, true, false, 0.1)
assert.equal(s.on, false)
stepStance(s, 'manual', 30, false, true, 0.1)
assert.equal(s.on, true)
stepStance(s, 'off', 2, true, true, 0.1)
assert.equal(s.on, false)
assert.equal(normalizeStance('manual'), 'manual')
assert.equal(normalizeStance('x'), 'auto')

console.log('lockon tests passed')
