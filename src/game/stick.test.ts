import assert from 'node:assert/strict'
import { STICK, moveCurve, moveVector, stickPush } from './stick.ts'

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

// the phone stick: in the open a full push is one radius, near the edge what room there is
const open = stickPush(200, 200, 200 + STICK.radius / 2, 200, 0, 390)
assert.deepEqual([open.x, open.y, open.ox, open.oy], [0.5, 0, 200, 200])
for (const ox of [20, 40, 60, 90, 200]) {
  const at = stickPush(47 + ox, 200, 47 + STICK.edge, 200, 47, 390)
  assert.ok(at.x <= (ox >= STICK.least + STICK.edge ? -0.999 : -0.5), `a thumb put down ${ox} px from the notch runs left (${at.x})`)
}
assert.ok(stickPush(200, 340, 200, 363, 0, 369).y >= STICK.full, 'and backwards from just over the home bar')
// past the rim the stick comes along: the way stays, never more than full, and turning back is felt at once
const far = stickPush(200, 200, 320, 200, 0, 390)
assert.ok(Math.abs(far.x - 1) < 1e-9 && Math.abs(far.ox - (320 - STICK.radius)) < 1e-9)
assert.ok(stickPush(far.ox, far.oy, 300, 200, 0, 390).x < 0.7)
for (let a = 0; a < 6.28; a += 0.2) {
  const p = stickPush(70, 330, 70 + Math.cos(a) * 150, 330 + Math.sin(a) * 150, 47, 369)
  assert.ok(Math.abs(Math.hypot(p.x, p.y) - 1) < 1e-9)
  const again = stickPush(p.ox, p.oy, 70 + Math.cos(a) * 150, 330 + Math.sin(a) * 150, 47, 369)
  assert.ok(Math.abs(again.x - p.x) < 0.35 && Math.abs(again.y - p.y) < 0.35, `no jump at ${a.toFixed(1)}`)
}

console.log('stick tests passed')
