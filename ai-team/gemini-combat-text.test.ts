import assert from 'node:assert/strict'
import { formatAmount, mergeKey, numberMotion } from './combat-text.ts'

assert.equal(formatAmount(0), '0')
assert.equal(formatAmount(-0), '0')
assert.equal(formatAmount(42), '42')
assert.equal(formatAmount(999), '999')
assert.equal(formatAmount(1000), '1k')
assert.equal(formatAmount(1234), '1.2k')
assert.equal(formatAmount(1560), '1.6k')
assert.equal(formatAmount(-1234), '-1.2k')

const start = numberMotion(0, 1.0)
assert.equal(start.rise, 0)
assert.equal(start.scale, 1.0)
assert.equal(start.alpha, 1.0)

const mid = numberMotion(0.4, 1.0)
assert.ok(mid.rise > 0 && mid.rise < 40)
assert.equal(mid.scale, 1.0)
assert.equal(mid.alpha, 1.0)

const end = numberMotion(1.0, 1.0)
assert.equal(end.rise, 40)
assert.equal(end.scale, 1.0)
assert.equal(end.alpha, 0)

const k1 = mergeKey(10, 20, 'fire', 1.05)
const k2 = mergeKey(10.5, 20.4, 'fire', 1.15)
assert.equal(k1, k2)
assert.notEqual(k1, mergeKey(10.5, 20.4, 'water', 1.15))
assert.notEqual(k1, mergeKey(25, 20, 'fire', 1.15))

console.log('combat-text.test.ts passed')
