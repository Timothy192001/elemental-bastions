import assert from 'node:assert/strict'
import { REWARD, parryExtra, parryFlavour } from './rewards.ts'

assert.equal(parryFlavour('earth'), 'absorb')
assert.equal(parryFlavour('fire'), 'scorch')
assert.equal(parryFlavour('air'), 'evade')
assert.equal(parryFlavour('water'), 'redirect')
assert.equal(parryExtra('water'), 0.03)
assert.equal(parryExtra('earth'), 0)
assert.ok(REWARD.perfect.slowScale < 1 && REWARD.perfect.riposteDmg > 1)
console.log('rewards ok')
