import assert from 'node:assert/strict'
import { BOT_COMBAT, GUARD_LEAD, backsOff, guardKind, guardPress } from './bot-combat.ts'
import { GUARD } from './guard.ts'

assert.equal(BOT_COMBAT.recruit.perfectParry, 0.05)
assert.equal(BOT_COMBAT.samurai.perfectParry, 0.2)
assert.equal(BOT_COMBAT.shogun.perfectParry, 0.45)
assert.equal(guardKind(BOT_COMBAT.shogun, 0.44), 'perfect')
assert.equal(guardKind(BOT_COMBAT.shogun, 0.5), 'normal')
assert.equal(guardKind(BOT_COMBAT.shogun, 0.7), 'block')
// a perfect press lands in the perfect part, a normal one past it, both inside the window
assert.ok(GUARD_LEAD.perfect < GUARD.perfectWindow)
assert.ok(GUARD_LEAD.normal > GUARD.perfectWindow && GUARD_LEAD.normal < GUARD.parryWindow)
assert.equal(guardPress(0.1, 0.5, 'perfect'), 0.47)
assert.equal(guardPress(0.49, 0.5, 'perfect'), 0.49, 'never sooner than the bot can react')
assert.equal(guardPress(0.1, 0.5, 'block'), 0.1)
assert.ok(backsOff(BOT_COMBAT.samurai, 0.75) && !backsOff(BOT_COMBAT.samurai, 0.5))
console.log('bot-combat ok')
