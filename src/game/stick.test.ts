import assert from 'node:assert/strict'
import { STICK, moveCurve, moveVector } from './stick.ts'

// dead zone, full zone, and a curve that rises all the way
assert.equal(moveCurve(0), 0)
assert.equal(moveCurve(STICK.dead), 0)
assert.equal(moveCurve(STICK.full), 1)
assert.equal(moveCurve(1), 1)
let last = 0
for (let m = 0; m <= 1.0001; m += 0.01) {
  const v = moveCurve(m)
  assert.ok(v >= last - 1e-12 && v <= 1, `rises at ${m}`)
  last = v
}
// small pushes walk: a third of the way out is well under a third of the speed, half way under half
assert.ok(moveCurve(0.33) < 0.3)
assert.ok(moveCurve(0.5) < 0.5 && moveCurve(0.5) > 0.3)
// the outer 15% holds a full run without the thumb at the edge
assert.equal(moveCurve(0.86), 1)

// radial: a diagonal keeps its direction, and is not cut by a per-axis dead zone
const [dx, dy] = moveVector(0.06, 0.6)
assert.ok(Math.abs(Math.atan2(dx, dy) - Math.atan2(0.06, 0.6)) < 1e-9)
assert.ok(dx > 0, 'a small sideways part survives')
const [fx, fy] = moveVector(0.7, 0.7)
assert.ok(Math.abs(Math.hypot(fx, fy) - 1) < 1e-9, 'full diagonal = full speed')
assert.deepEqual(moveVector(0.03, 0.04), [0, 0])
// controller numbers
assert.equal(moveCurve(STICK.padDead, STICK.padDead, STICK.padFull), 0)
assert.equal(moveCurve(0.95, STICK.padDead, STICK.padFull), 1)

console.log('stick tests passed')
