import assert from 'node:assert/strict'
import { GUARD_ASSIST, autoBlocks, autoBlockDefault } from './guard-assist.ts'

const base = { on: true, idle: true, unblockable: false, cosFront: 1 }
assert.equal(autoBlocks(base), true, 'a blow from straight ahead is blocked')
assert.equal(autoBlocks({ ...base, on: false }), false, 'setting off')
assert.equal(autoBlocks({ ...base, idle: false }), false, 'busy attacking')
assert.equal(autoBlocks({ ...base, unblockable: true }), false, 'perils land')
assert.equal(autoBlocks({ ...base, cosFront: Math.cos(GUARD_ASSIST.halfAngle) + 0.01 }), true, 'edge of the arc')
assert.equal(autoBlocks({ ...base, cosFront: 0 }), false, 'from the side')
assert.equal(autoBlocks({ ...base, cosFront: -1 }), false, 'from behind')
assert.equal(autoBlockDefault(true), true)
assert.equal(autoBlockDefault(false), false)
console.log('guard-assist ok')
