import assert from 'node:assert/strict'
import { SOFT, groundFade } from './fx.ts'

// Step 57: the ground fade is 0 at the ground, 1 well above it, and never under its minimum height
assert.equal(groundFade(0, 1), 0)
assert.equal(groundFade(-1, 1), 0)
assert.equal(groundFade(5, 1), 1)
assert.ok(groundFade(SOFT.minFade * 0.5, 0.01) > 0.4 && groundFade(SOFT.minFade * 0.5, 0.01) < 0.6)
assert.ok(groundFade(0.2, 2) < groundFade(0.2, 0.5), 'a big puff fades over more height')

// Step 58's flipbook atlas gave way to main's particle atlas (element look pass) at the merge.

console.log('fx tests passed')
