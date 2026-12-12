import assert from 'node:assert/strict'
import { JUGGLE, comboScale, juggleGravity, juggleHit, juggleHittable, juggleLaunch, makeJuggle, stepJuggle, useBound, useDrop } from './juggle.ts'

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
near(comboScale(1), 1)
near(comboScale(2), 0.9)
near(comboScale(5), 0.6)
near(comboScale(8), 0.3)
near(comboScale(20), 0.3)

// a launch then hits: scaled, kept up with low gravity; flip-out after 8 air hits
{
  const s = makeJuggle()
  near(juggleHit(s), 1)
  juggleLaunch(s)
  for (let i = 2; i <= 8; i++) {
    near(juggleHit(s), comboScale(i))
    assert.equal(juggleGravity(s), JUGGLE.lowGravity)
    stepJuggle(s, 0.1, false)
  }
  juggleHit(s)
  stepJuggle(s, 0.05, false)
  assert.ok(s.flipped && !s.airborne, 'flips out after 8 air hits')
  assert.ok(!juggleHittable(s))
  stepJuggle(s, JUGGLE.flipIframes, true)
  assert.ok(juggleHittable(s))
}
// 1.6 s in the air: flip-out
{
  const s = makeJuggle()
  juggleLaunch(s)
  let flipped = false
  for (let t = 0; t < 2; t += 1 / 30) {
    stepJuggle(s, 1 / 30, false)
    if (s.flipped) flipped = true
  }
  assert.ok(flipped)
}
// landing ends it; the combo resets after a 1 s gap on the ground
{
  const s = makeJuggle()
  juggleLaunch(s)
  stepJuggle(s, 0.3, true)
  assert.ok(!s.airborne)
  juggleHit(s)
  juggleHit(s)
  stepJuggle(s, 1.2, true)
  near(juggleHit(s), 1)
}
// one Bound per combo
{
  const s = makeJuggle()
  assert.ok(useBound(s))
  assert.ok(!useBound(s))
  stepJuggle(s, 2, true)
  juggleHit(s)
  assert.ok(useBound(s), 'a new combo gets one again')
}
// one Element Drop per combo
{
  const s = makeJuggle()
  juggleHit(s)
  assert.equal(useDrop(s), true)
  assert.equal(useDrop(s), false)
  stepJuggle(s, 2, true)
  juggleHit(s)
  assert.equal(useDrop(s), true)
}
console.log('juggle ok')
