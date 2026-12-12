import assert from 'node:assert/strict'
import { REDIRECT, canRedirect, redirectTarget } from './peril.ts'

assert.equal(canRedirect(true, 99, 'earth', false, 0.9), true, 'anyone in the air')
assert.equal(canRedirect(false, 99, 'fire', false, 0.9), false)
assert.equal(canRedirect(false, 0.2, 'fire', false, 0.9), true, 'Fire, heavy as it strikes')
assert.equal(canRedirect(false, 0.3, 'fire', false, 0.9), false, 'too early')
assert.equal(canRedirect(false, 0.1, 'water', false, 0.9), false, 'only Fire on the ground')
assert.equal(canRedirect(false, 99, 'water', true, 0.2), true, 'a shogun bot sometimes')
assert.equal(canRedirect(false, 99, 'water', true, 0.8), false)
assert.equal(REDIRECT.damage, 1.2)
// nearest in front, nobody behind, nobody past the range
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: 8 }, { dx: 0.5, dz: 4 }, { dx: 0, dz: -2 }]), 1)
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: -3 }]), -1)
assert.equal(redirectTarget(0, 1, [{ dx: 0, dz: 20 }]), -1)
console.log('peril ok')
