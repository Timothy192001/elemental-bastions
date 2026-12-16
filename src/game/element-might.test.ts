import assert from 'node:assert/strict'
import { MIGHT, mightCost, mightK, mightTarget } from './element-might.ts'
import { HORDE } from './horde.ts'
import { SIGNATURE } from './signature.ts'

// only the player's side is mightier
for (const t of ['captain', 'heavy', 'soldier', 'horde'] as const) assert.equal(mightK(false, t), 1)
// plain soldiers suffer most, captains least, every target more than before
assert.ok(mightK(true, 'horde') > mightK(true, 'soldier'))
assert.ok(mightK(true, 'soldier') > mightK(true, 'heavy'))
assert.ok(mightK(true, 'heavy') > mightK(true, 'captain'))
assert.ok(mightK(true, 'captain') > 1 && mightK(true, 'captain') <= 1.5, 'duels stay a fight')

// balance kinds
assert.equal(mightTarget('soldier'), 'soldier')
assert.equal(mightTarget('brute'), 'heavy')
assert.equal(mightTarget('vanguard'), 'heavy')
for (const k of ['captain', 'hero', 'rival', 'warlord']) assert.equal(mightTarget(k), 'captain')

// a 12-damage element hit (the weakest area hits) drops a horde archer; a swordsman takes at most two
const hp = HORDE.stats
assert.ok(12 * MIGHT.damage.horde >= hp.bow.hp, `archer ${hp.bow.hp}`)
assert.ok(2 * 12 * MIGHT.damage.horde >= hp.sword.hp, `swordsman ${hp.sword.hp}`)

// Energy: a full bar now pays for at least 1.6x as many moves and refills 1.5x faster
assert.ok(SIGNATURE.energy.max / mightCost(30) >= 1.6 * (SIGNATURE.energy.max / 30))
assert.ok(MIGHT.energy.regen >= 1.5)

console.log('element-might ok')
