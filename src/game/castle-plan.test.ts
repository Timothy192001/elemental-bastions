import assert from 'node:assert/strict'
import { REAL_CASTLE, castlePieces, castleRole, onTerrace, overlap } from './castle-plan.ts'

// material names in the kit go to the capital's materials
assert.equal(castleRole('stone'), 'stone')
assert.equal(castleRole('tile'), 'roof')
assert.equal(castleRole('plaster'), 'plaster')
assert.equal(castleRole('paper'), 'plaster')
for (const n of ['timber', 'wood', 'vermilion', 'gold', '']) assert.equal(castleRole(n), 'dark')

const pieces = castlePieces()
assert.equal(pieces.length, 5)
const [keep, ...turrets] = pieces
assert.equal(keep.file, REAL_CASTLE.keep)
// everything stands on the terrace
assert.ok(onTerrace(keep, Math.max(...REAL_CASTLE.keepHalf)))
for (const t of turrets) assert.ok(onTerrace(t, REAL_CASTLE.turretHalf), `turret at ${t.x}, ${t.z} off the terrace`)
// turrets touch the keep's corners at most (under half a metre), never each other
const th = [REAL_CASTLE.turretHalf, REAL_CASTLE.turretHalf] as const
for (const t of turrets) {
  assert.ok(overlap(keep, REAL_CASTLE.keepHalf, t, th) < 0.5, 'a turret sinks into the keep')
  for (const u of turrets) if (u !== t) assert.equal(overlap(t, th, u, th), 0)
}
// the keep still rules: taller than any turret by its scale
assert.ok(REAL_CASTLE.keepScale > REAL_CASTLE.turretScale)
console.log('castle-plan ok')
