import assert from 'node:assert/strict'
import { BOOST, RIBBON, boostFoot, boostLook, ribbonAlpha, ribbonWidth, surgeHeight, type BoostLook } from './jump-boost.ts'
import { MOVE, PILLAR } from './move.ts'
import { BEDS, PILLAR_LOOK, collarUp, pillarStands } from './pillar-look.ts'

const look: BoostLook = { head: 0, foot: 0, wide: 0, alpha: 0 }

for (const el of ['fire', 'air', 'water'] as const) {
  const L = BOOST.life[el]
  let was = { ...boostLook(el, 0, look) }
  let top = 0
  for (let t = 1 / 240; t < L; t += 1 / 240) {
    const q = boostLook(el, t, look)
    for (const k of ['head', 'foot', 'wide', 'alpha'] as const) {
      assert.ok(Number.isFinite(q[k]) && q[k] >= 0, `${el} ${k}`)
      if (t > 0.06) assert.ok(Math.abs(q[k] - was[k]) < 0.14, `${el}: ${k} does not jump at ${t.toFixed(2)}`)
    }
    assert.ok(q.foot <= 1 && q.alpha <= 1 + 1e-9)
    top = Math.max(top, q.head)
    was = { ...q }
  }
  assert.ok(top > 0.95, `${el} reaches the feet`)
  assert.ok(boostLook(el, 0.2, look).head > 0.8 && look.alpha > 0.9, `${el} is up while they still rise`)
  assert.ok(boostLook(el, L - 1 / 240, look).alpha < 0.02, `${el} is gone before it is taken away`)
  assert.equal(boostLook(el, L, look).alpha, 0)
  assert.equal(boostLook(el, -1, look).alpha, 0)
}
assert.ok(boostLook('water', 0.9, look).head < 0.3, 'the water falls back')

// from the ground under a jump, in the air under somebody higher
assert.equal(boostFoot(1.3), 0)
assert.equal(boostFoot(5), 5 - BOOST.hang)

// Earth: one short surge, no ladder
{
  const S = BOOST.surge
  assert.ok(surgeHeight(1.3, PILLAR.height) > 2 && surgeHeight(0, PILLAR.height) > 1)
  assert.equal(surgeHeight(9, PILLAR.height), PILLAR.height)
  assert.ok(S.stand + S.sink < 1, 'gone before the next jump could bring another')
  assert.equal(pillarStands(S.stand, S.stand, S.sink), 1)
  assert.equal(pillarStands(S.stand + S.sink, S.stand, S.sink), 0)
  assert.ok(pillarStands(PILLAR_LOOK.stand) === 1 && pillarStands(PILLAR_LOOK.stand + PILLAR_LOOK.sink) === 0, 'the ride\'s own pillar as ever')
  assert.equal(collarUp(1, S.collarStay + S.collarSink, S.collarStay, S.collarSink), 0)
  assert.ok(collarUp(1, PILLAR_LOOK.collarStay - 0.1) === 1 && BEDS.length > 6)
}

// the ribbons fade both along themselves and with time, and outlive no flip by much
assert.equal(ribbonAlpha(0.1, 0), 0)
assert.equal(ribbonAlpha(0.1, 1), 0)
assert.equal(ribbonAlpha(RIBBON.life, 0.3), 0)
assert.ok(ribbonAlpha(0.02, 0.15) > 0.35 && ribbonAlpha(0.02, 0.15) <= RIBBON.alpha)
assert.ok(ribbonWidth(0.2) > ribbonWidth(0.9) && ribbonWidth(0.2) <= RIBBON.width)
assert.ok(RIBBON.life < MOVE.flipTime)
assert.ok(RIBBON.samples / 60 > RIBBON.life, 'enough points at sixty a second')
console.log('jump-boost: all good')
