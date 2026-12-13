import assert from 'node:assert/strict'
import { STANDOFF, canChallenge, inFeint, judge, makePlan, streakCut, winDamage } from './standoff.ts'

// deterministic
assert.deepEqual(makePlan('shogun', 42), makePlan('shogun', 42))
assert.notEqual(JSON.stringify(makePlan('shogun', 42)), JSON.stringify(makePlan('shogun', 43)))
// delays and feint counts per skill, over many seeds
for (let seed = 1; seed < 300; seed++) {
  for (const sk of ['recruit', 'samurai', 'shogun', 'rival'] as const) {
    const p = makePlan(sk, seed)
    assert.ok(p.slideAt >= 1.4 && p.slideAt <= 4.0, `${sk} ${seed} delay`)
    assert.ok(Math.abs(p.attackAt - p.slideAt - STANDOFF.slide) < 1e-9)
    const hi = STANDOFF.feints[sk][1]
    assert.ok(p.feints.length <= hi, `${sk} feints`)
    for (const f of p.feints) assert.ok(f + STANDOFF.feintTime <= p.slideAt, `${sk} ${seed} feint before the slide`)
    assert.equal(p.window, STANDOFF.window[sk])
  }
}
assert.equal(makePlan('recruit', 5).feints.length, 0)
assert.equal(makePlan('samurai', 5).feints.length, 1)
// every window: in = win, just after = late, before = early, on a feint = feint, never released = late
for (const sk of ['recruit', 'samurai', 'shogun', 'rival'] as const) {
  const p = makePlan(sk, 7)
  assert.equal(judge(p, p.slideAt + 0.01, p.slideAt + 0.01), 'win', sk)
  assert.equal(judge(p, p.slideAt + p.window - 0.01, p.slideAt + p.window), 'win', sk)
  assert.equal(judge(p, p.slideAt + p.window + 0.02, p.slideAt + 1), 'late', sk)
  assert.equal(judge(p, p.slideAt - 0.05, p.slideAt), inFeint(p, p.slideAt - 0.05) ? 'feint' : 'early', sk)
  assert.equal(judge(p, null, p.slideAt + 0.01), 'pending', sk)
  assert.equal(judge(p, null, p.slideAt + p.window + 0.01), 'late', sk)
  for (const f of p.feints) assert.equal(judge(p, f + 0.05, f + 0.05), 'feint', sk)
}
// start rules
assert.equal(canChallenge(10, 4, true), true)
assert.equal(canChallenge(5, 4, true), false)
assert.equal(canChallenge(15, 4, true), false)
assert.equal(canChallenge(10, 2, true), false)
assert.equal(canChallenge(10, 4, false), false)
// rewards
assert.equal(winDamage('soldier', 30, 40), 30)
assert.equal(winDamage('captain', 3000, 3000), 1200)
assert.equal(winDamage('rival', 3000, 3000), 750)
// streak
assert.equal(streakCut(2, 0.2), true)
assert.equal(streakCut(3, 0.2), false)
assert.equal(streakCut(2, 0.6), false)
console.log('standoff ok')
