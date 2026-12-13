import assert from 'node:assert/strict'
import {
  END, endMove, ENDING, canEnd, canGroundFinish, endDamage, endInvulnerable, endPhase, fadeShare, pipLine,
} from './finisher.ts'

// reach and broken
assert.equal(canEnd(true, 2.9), true)
assert.equal(canEnd(true, 3.1), false)
assert.equal(canEnd(false, 1), false)
assert.equal(canEnd(true, 1, false), false)

// every strike 0.9-1.3 s, blow inside it, original names
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  const m = END[el]
  assert.ok(m.time >= 0.9 && m.time <= 1.3, el)
  assert.ok(m.blow > 0 && m.blow < m.time, el)
  assert.equal(endInvulnerable(0.01, el), true)
  assert.equal(endInvulnerable(m.time + 0.01, el), false)
  assert.equal(endPhase(0, el), 'wind')
  assert.equal(endPhase(m.blow + 0.05, el), 'blow')
  assert.equal(endPhase(m.time - 0.01, el), 'after')
  assert.equal(endPhase(m.time, el), 'done')
  assert.equal(fadeShare(m.blow, el), 0)
  assert.equal(fadeShare(m.time, el), 1)
}
assert.deepEqual(Object.values(END).map((m) => m.name), ['Ash Bloom', 'Still Water', 'Stone Tomb', 'Last Breeze'])

// damage: soldiers die, captains 35%, rivals one pip
assert.equal(endDamage('soldier', 40, 60), 40)
assert.equal(endDamage('captain', 2000, 3000), 1050)
assert.equal(endDamage('captain', 500, 3000), 500)
assert.equal(pipLine(3000, 3000, 2), 1500)
assert.equal(pipLine(1400, 3000, 2), 0)
assert.equal(endDamage('rival', 2600, 3000, 2), 1100) // down to the pip line
assert.equal(endDamage('rival', 1200, 3000, 2), 1200) // the last pip

// grounded finish
assert.equal(canGroundFinish(true, true, 1.9), true)
assert.equal(canGroundFinish(true, false, 1), false)
assert.equal(canGroundFinish(true, true, 2.5), false)

const g = endMove('earth', true)
assert.equal(g.time, 0.5)
assert.ok(g.blow < g.time)
assert.equal(g.soldier, 'stone')
assert.equal(ENDING.surge, 30)
assert.equal(ENDING.shedPips, 1)
console.log('finisher ok')
