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
