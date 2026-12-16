import assert from 'node:assert/strict'
import { MOVE } from '../move.ts'
import { ARENA_MOVE, applyArenaMove, arenaMoveOn } from './arena-move.ts'

const before = { ...MOVE }
assert.ok(!arenaMoveOn())
applyArenaMove(true)
assert.ok(arenaMoveOn())
assert.ok(MOVE.runRamp < before.runRamp && MOVE.stepDistance > before.stepDistance && MOVE.jumpSpeed > before.jumpSpeed)
assert.ok(MOVE.stopTime > before.stopTime, 'a longer slide when stopping')
applyArenaMove(false)
assert.deepEqual({ ...MOVE }, before, 'every other mode gets its own numbers back')
assert.ok(ARENA_MOVE.runK > 1)
console.log('arena-move ok')
