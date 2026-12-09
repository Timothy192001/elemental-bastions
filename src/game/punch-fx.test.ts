import assert from 'node:assert/strict'
import { DASH_FX, FIST, burstFor, coneDir, dashLean, fistLevel, pushLevel, share, thrustDir, thrustPoint, thrustSide } from './punch-fx.ts'

// --- fists ---
assert.equal(fistLevel(0, 0), 0, 'nothing before the first punch starts')
assert.equal(fistLevel(FIST.grow, 0), 1, 'fully shown once grown')
assert.ok(fistLevel(FIST.grow * 0.5, 0) > 0.4 && fistLevel(FIST.grow * 0.5, 0) < 0.6, 'grows in')
assert.equal(fistLevel(1, FIST.hold), 1, 'still shown just after the combo')
assert.ok(fistLevel(1, FIST.hold + FIST.fade * 0.5) < 0.6, 'fades after the hold')
assert.equal(fistLevel(1, FIST.hold + FIST.fade + 0.01), 0, 'gone after the fade')

for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  const b = burstFor(el, 0)
  const fin = burstFor(el, 3)
  assert.ok(b.n > 0 && b.speed > 0 && b.life > 0, `${el} burst has particles`)
  assert.ok(fin.n > b.n && fin.speed >= b.speed, `${el} finisher is bigger`)
  // the burst reaches about FIST.reach (speed x life, with drag) and no more than ~2x
  assert.ok(b.speed * b.life > 1.5 && b.speed * b.life < FIST.reach * 2.5, `${el} burst reach ${(b.speed * b.life).toFixed(2)}`)
}
assert.equal(share(10, 0), 5)
assert.equal(share(10, 2), 10)
assert.equal(share(1, 0), 1, 'never zero')

// cone: centred on the yaw, unit length, inside the spread
{
  const [x, y, z] = coneDir(0, 0.2, 0.5, 0.5)
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z - 1) < 1e-9, 'straight ahead at the middle')
  for (const [r1, r2] of [[0, 0], [1, 1], [0.2, 0.9]]) {
    const d = coneDir(Math.PI / 2, 0.2, r1, r2)
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9, 'unit')
    assert.ok(d[0] > Math.cos(0.25), 'inside the cone around +x')
  }
}

// --- dash ---
assert.equal(thrustSide(false), 'back', 'a forward dash pushes out behind')
assert.equal(thrustSide(true), 'front', 'a backward dash pushes out in front')
{
  // facing +z: forward dash -> element flies to -z; backward dash -> element flies to +z (ahead)
  assert.deepEqual(thrustDir(false, 0, 1), [-0, -1])
  assert.deepEqual(thrustDir(true, 0, 2), [0, 1])
  const [px, pz] = thrustPoint(true, 10, 10, 1, 0)
  assert.ok(Math.abs(px - (10 + DASH_FX.offset)) < 1e-9 && pz === 10, 'backward dash: the push comes out in front')
  const [qx] = thrustPoint(false, 10, 10, 1, 0)
  assert.ok(qx < 10, 'forward dash: the push comes out behind')
}
assert.equal(pushLevel(0.05, 0.28), 1)
assert.ok(pushLevel(0.27, 0.28) < 0.1, 'the push eases off')
assert.equal(pushLevel(0.3, 0.28), 0)
assert.ok(dashLean(false) > 0 && dashLean(true) < 0, 'lean into a forward dash, back against a backward one')

console.log('punch-fx tests passed')
