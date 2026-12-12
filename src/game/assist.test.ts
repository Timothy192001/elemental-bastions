import assert from 'node:assert/strict'
import { ASSIST, HIT_STOP, HIT_STOP_MAX, assistDefault, hitStopFor, pickEnder } from './assist.ts'

const t = (o: Partial<{ blocking: boolean; shield: boolean; shinobi: boolean; airborne: boolean; brute: boolean }>) => ({ blocking: false, shield: false, shinobi: false, airborne: false, brute: false, ...o })
assert.equal(pickEnder(t({ blocking: true })), 'breaker')
assert.equal(pickEnder(t({ shield: true, shinobi: true })), 'breaker')
assert.equal(pickEnder(t({ shinobi: true })), 'rising')
assert.equal(pickEnder(t({ airborne: true })), 'rising')
assert.equal(pickEnder(t({ brute: true })), 'ender')
assert.equal(pickEnder(t({})), null)
assert.equal(pickEnder(null), null)
assert.equal(ASSIST.damage, 0.9)
assert.equal(HIT_STOP.light, 0.04)
assert.equal(hitStopFor('light', 0), 0.04)
assert.equal(hitStopFor('ending', 0.1), HIT_STOP_MAX)
assert.equal(hitStopFor('drop', 0.14), 0.14, 'a longer one running is kept')
assert.ok(hitStopFor('ending', 1) <= HIT_STOP_MAX, 'never past the cap')
assert.ok(assistDefault(true) && !assistDefault(false))
console.log('assist ok')
