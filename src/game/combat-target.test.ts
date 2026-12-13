import assert from 'node:assert/strict'
import { TARGET, angleOff, combatTarget } from './combat-target.ts'

const foe = (id: number, x: number, z: number, alive = true) => ({ id, x, z, alive })

// camera yaw 0 looks along +z
assert.ok(Math.abs(angleOff(0, 0, 0, 0, 5)) < 1e-9)
assert.ok(Math.abs(Math.abs(angleOff(0, 0, 0, 5, 0)) - Math.PI / 2) < 1e-9)

// nothing near: -1
assert.equal(combatTarget([], 0, 0, 0), -1)
assert.equal(combatTarget([foe(1, 0, TARGET.range + 0.5)], 0, 0, 0), -1, 'too far')
assert.equal(combatTarget([foe(1, 0, -3)], 0, 0, 0), -1, 'behind')
assert.equal(combatTarget([foe(1, 0, 3, false)], 0, 0, 0), -1, 'dead')
// in front wins over off to the side, and nearer wins between two straight ahead
assert.equal(combatTarget([foe(1, 2.5, 2.5), foe(2, 0.2, 4)], 0, 0, 0), 2)
assert.equal(combatTarget([foe(1, 0, 6), foe(2, 0, 3)], 0, 0, 0), 2)
// turning the camera changes the pick
assert.equal(combatTarget([foe(1, 4, 0), foe(2, 0, 4)], 0, 0, Math.PI / 2), 1)
// a live lock wins anywhere; a dead lock falls back to the normal pick
assert.equal(combatTarget([foe(1, 0, 3), foe(9, 0, -15)], 0, 0, 0, 9), 9)
assert.equal(combatTarget([foe(1, 0, 3), foe(9, 0, -15, false)], 0, 0, 0, 9), 1)
assert.equal(combatTarget([foe(1, 0, 3)], 0, 0, 0, 42), 1, 'a lock on someone not listed falls back')

console.log('combat-target ok')
