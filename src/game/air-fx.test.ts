import assert from 'node:assert/strict'
import { AIR, bladeFx, hitLift, pressesAlong, rippleAt, share, spiralPoint, streakAlpha, streakStrength, waveLean } from './air-fx.ts'
import { BENDS } from './bend.ts'
import { COMBOS } from './combo.ts'

// each cut has its own look: streak, puff, trail (the thrust), spiral (the rising cut that launches)
assert.deepEqual([0, 1, 2, 3].map(bladeFx), ['streak', 'puff', 'trail', 'spiral'])
assert.equal(COMBOS.air[2].kind, 'thrust')
assert.ok(COMBOS.air[3].launch > 0, 'the rising cut lifts the player')

// air is mostly invisible: white streaks only show clearly on the fastest moves
assert.ok(streakStrength('trail') > streakStrength('streak') * 2)
assert.ok(streakStrength('streak') < 0.2)
assert.equal(streakAlpha(0), 1)
assert.ok(streakAlpha(AIR.streak.life * 0.5) < 0.3)
assert.equal(streakAlpha(AIR.streak.life), 0)

// tiers
assert.equal(share(10, 'low'), 5)
assert.equal(share(1, 'low'), 1)
assert.equal(share(0, 'medium'), 0)
assert.equal(share(1e6, 'high'), AIR.maxPerEffect)

// ripples grow outward and fade away
const { r0, r1, time } = AIR.ripple.slam
const a = rippleAt(time * 0.2, r0, r1, time)
const b = rippleAt(time * 0.7, r0, r1, time)
assert.ok(b.r > a.r)
assert.ok(a.k > b.k)
assert.equal(rippleAt(time, r0, r1, time).k, 0)
assert.ok(rippleAt(time * 0.99, r0, r1, time).r <= r1)

// the grass wave: flat just behind the front, untouched far ahead, springing back after it passes
const age = 0.3
const front = AIR.wave.speed * age
assert.ok(waveLean(front - 0.3, age) > 0.5, 'flattened just behind the front')
assert.equal(waveLean(front + 2, age), 0, 'grass ahead of the wave stands')
assert.ok(waveLean(front - 2.5, age) < waveLean(front - 0.3, age), 'grass the wave passed is springing back')
assert.equal(waveLean(1, AIR.wave.life), 0)
// the slam's wave reaches past its hit area within its life
assert.ok(AIR.wave.speed * AIR.wave.life > BENDS.air.air.area)

// the leaf spiral turns about the player and climbs
const s0 = spiralPoint(0, 0, 10)
const s1 = spiralPoint(AIR.spiral.time, 0, 10)
assert.ok(s1.angle - s0.angle > Math.PI * 2, 'more than one full turn')
assert.ok(s1.y > s0.y)
assert.ok(s1.r <= AIR.spiral.radius + 1e-9)

// pressing grass along a path keeps the remainder, so a slow shot still presses
let carry = 0
let n = 0
for (let i = 0; i < 40; i++) {
  const r = pressesAlong(0.2, carry)
  n += r.n
  carry = r.carry
}
assert.equal(n, Math.floor(8 / AIR.path.step))

// a strong air hit lifts the target a little; a light one does not
assert.equal(hitLift(BENDS.air.forward.knock), 0)
assert.ok(hitLift(BENDS.air.neutral.knock) > 0)
assert.ok(hitLift(BENDS.air.neutral.knock) < 4, 'a small lift, not a launch')
console.log('air-fx tests passed')

// Step 61: the Low tier shows air through clearer streaks, dust and grass instead of the ripple
{
  const { streakOnTier, shareOf, lowRipple } = await import('./air-fx.ts')
  assert.equal(streakOnTier(AIR.streak.faint, 'medium'), AIR.streak.faint)
  assert.ok(streakOnTier(AIR.streak.faint, 'low') > AIR.streak.faint, 'Low streaks are clearer')
  assert.ok(streakOnTier(AIR.streak.fast, 'low') <= AIR.low.streakMax)
  assert.equal(streakOnTier(0, 'low'), 0)
  assert.equal(shareOf(10, 'low', 'dust'), 10, 'Low keeps the dust')
  assert.equal(shareOf(10, 'low', 'leaves'), 5, 'Low halves the leaves')
  assert.equal(shareOf(10, 'medium', 'dust'), 10)
  assert.equal(lowRipple('slam', 'medium', 0), null, 'Medium has the real ripple')
  assert.equal(lowRipple('slam', 'low', 5), null, 'nothing on the ground for a ripple high up')
  const r = lowRipple('slam', 'low', 0.5)
  assert.ok(r && r.dust > 0 && r.speed > 0 && r.wave > 1)
}

// duel modes: what air leaves (writer 3): the pale ring lands on the true hit radius, clods on the downwind rim
{
  const { AIR_MARKS, scourSize, scourParts, clodCount, clodSpot } = await import('./air-fx.ts')
  {
    const size = scourSize(2.4)
    assert.ok(Math.abs((size / 2) * AIR_MARKS.ringAt - 2.4) < 1e-9, 'the shield ring at 2.4 m')
    assert.deepEqual(scourParts(2.4), [{ x: 0, z: 0, size }])
  }
  // a big ring (the Air Cannon's 4.6 m, the pound's 6.3 m): patches with their middles on the true radius, all round
  for (const r of [4.6, 6.3]) {
    const parts = scourParts(r)
    assert.ok(parts.length >= 6 && parts.length <= 12, `${r}: ${parts.length} patches`)
    for (const p of parts) assert.ok(Math.abs(Math.hypot(p.x, p.z) - r) < 1e-9)
    assert.ok(parts.every((p) => p.size <= AIR_MARKS.most))
  }
  assert.deepEqual(scourParts(0), [])
  assert.equal(scourSize(20), AIR_MARKS.most, 'never past the cap')
  assert.equal(scourSize(0), 0)
  for (const r of [1, 2.4, 4.6, 6.3, 20]) {
    const n = clodCount(r)
    assert.ok(n >= AIR_MARKS.clods.least && n <= AIR_MARKS.clods.most)
  }
  // downwind: every clod within 70 degrees of the wind's way, on the rim
  const n = 5
  for (let i = 0; i < n; i++) {
    for (const roll of [0, 0.5, 1]) {
      const p = clodSpot(i, n, 4, 1, 0, roll)
      const d = Math.hypot(p.x, p.z)
      assert.ok(d >= 4 * 0.9 - 1e-9 && d <= 4 * 1.15 + 1e-9, 'on the rim')
      assert.ok(p.x / d > Math.cos((70 * Math.PI) / 180), 'downwind')
    }
  }
  // no wind: all round
  const xs = Array.from({ length: 6 }, (_, i) => clodSpot(i, 6, 3, 0, 0, 0.5))
  assert.ok(xs.some((p) => p.x > 1) && xs.some((p) => p.x < -1) && xs.some((p) => p.z > 1) && xs.some((p) => p.z < -1))
  console.log('air-fx marks tests passed')
}
