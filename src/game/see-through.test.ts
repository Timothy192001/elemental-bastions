import assert from 'node:assert/strict'
import { SEE_THROUGH, seeCut } from './see-through.ts'

// camera at (0, 4, -8), player chest at (0, 1.3, 0)
const cut = (x: number, y: number, z: number) => seeCut(0, 4, -8, 0, 1.3, 0, x, y, z)
// a wall halfway along the sight line is cut, but never wholly
assert.ok(cut(0, 2.65, -4) > 0.7 && cut(0, 2.65, -4) <= SEE_THROUGH.most + 1e-9, 'on the line, mid-way: cut')
// off to the side by more than the radius: whole
assert.equal(cut(3, 2.65, -4), 0)
// right at the player (a wall they lean on) and behind them: whole
assert.equal(cut(0, 1.3, -0.2), 0)
assert.equal(cut(0, 1, 3), 0)
// at the lens: whole
assert.equal(cut(0, 4, -8), 0)
// the edge is soft
const e = cut(SEE_THROUGH.radius * 0.85, 2.65, -4)
assert.ok(e > 0 && e < cut(0, 2.65, -4))
console.log('see-through tests passed')
