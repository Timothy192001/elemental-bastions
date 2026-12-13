import assert from 'node:assert/strict'
import { DUEL_LOOK, hitBlast } from './duel-look.ts'
import { BLAST_SIZE, powerBoost, powerCount, setPowerBoost } from './move-power.ts'

// each hit's blast grows to the finisher, kicks bigger, all big enough to show
for (let s = 1; s < 4; s++) assert.ok(hitBlast(s, false) >= hitBlast(s - 1, false))
assert.ok(hitBlast(2, true) > hitBlast(2, false))
assert.ok(hitBlast(0, false) * DUEL_LOOK.blast >= BLAST_SIZE.min)
assert.ok(hitBlast(3, true) * DUEL_LOOK.blast <= BLAST_SIZE.max)
assert.equal(hitBlast(9, false), hitBlast(3, false))

// the duel boost scales particles and resets
const base = powerCount('fire', 20)
setPowerBoost(DUEL_LOOK.count, DUEL_LOOK.blast)
assert.ok(powerCount('fire', 20) > base * 1.5)
assert.ok(powerCount('fire', 1000) <= 400)
assert.equal(powerBoost().blast, DUEL_LOOK.blast)
setPowerBoost(1, 1)
assert.equal(powerCount('fire', 20), base)
console.log('duel-look ok')
