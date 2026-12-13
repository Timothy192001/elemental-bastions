import assert from 'node:assert/strict'
import { RIVAL, RIVALS, rivalCall, rivalFullName, rivalLine, rivalPeril, rivalPhase } from './rival.ts'

assert.equal(rivalFullName('fire'), 'Akane of the Ember Gate')
assert.equal(rivalFullName('earth'), 'Ganjiro the Unmoved')
assert.deepEqual(Object.values(RIVALS).map((r) => r.name), ['Akane', 'Nagisa', 'Ganjiro', 'Hibari'])
// 5:00 or 15 kills
assert.equal(rivalCall(299, 14), false)
assert.equal(rivalCall(300, 0), true)
assert.equal(rivalCall(60, 15), true)
// phases over both pips: 100-60% one, 60-30% two, under 30% three
assert.equal(rivalPhase(2, 1), 1)
assert.equal(rivalPhase(2, 0.3), 1) // 65%
assert.equal(rivalPhase(2, 0.1), 2) // 55%
assert.equal(rivalPhase(1, 0.7), 2) // 35%
assert.equal(rivalPhase(1, 0.5), 3) // 25%
// lines and perils
assert.ok(rivalLine('water', 'enter').includes('Nagisa of the Deep Tide'))
assert.ok(rivalLine('earth', 3).includes('his'))
assert.ok(rivalLine('air', 3).includes('her'))
assert.ok(rivalLine('fire', 'beaten').startsWith('Rival beaten'))
assert.equal(rivalPeril('fire', 0).name, 'Cinder Lunge')
assert.equal(rivalPeril('fire', 1).kind, 'storm')
assert.equal(RIVAL.pips, 2)
console.log('rival ok')
