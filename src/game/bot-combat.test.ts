import assert from 'node:assert/strict'
import { botSurge, BOT_COMBAT, GUARD_LEAD, backsOff, guardKind, guardPress, BOT_HEAVY, botHeavy } from './bot-combat.ts'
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
// combat-depth 17: bot captains' heavies
assert.equal(botHeavy('recruit', 0, false, null, 0.01, 0.5), null, 'recruits never charge')
assert.deepEqual(botHeavy('shogun', 0, false, null, 0.1, 0.5), { kind: 'neutral', hold: BOT_HEAVY.shogun.hold })
assert.equal(botHeavy('shogun', 2, false, null, 0.01, 0.5), null, 'only where the chain ends')
assert.equal(botHeavy('samurai', 2, true, null, 0.9, 0.5), null)
assert.deepEqual(botHeavy('samurai', 2, true, null, 0.1, 0.5), { kind: 'breaker', hold: 0 })
assert.deepEqual(botHeavy('samurai', 1, true, null, 0.1, 0.5), { kind: 'rising', hold: 0 })
assert.deepEqual(botHeavy('samurai', 4, true, null, 0.1, 0.5), { kind: 'ender', hold: 0 })
// shogun answers the foe's class
assert.equal(botHeavy('shogun', 3, true, { cls: 'vanguard', blocking: false }, 0.1, 0.5)?.kind, 'breaker')
assert.equal(botHeavy('shogun', 3, true, { cls: 'samurai', blocking: true }, 0.1, 0.5)?.kind, 'breaker')
assert.equal(botHeavy('shogun', 3, true, { cls: 'shinobi', blocking: false }, 0.1, 0.5)?.kind, 'rising')
assert.equal(botHeavy('shogun', 3, true, { cls: 'samurai', blocking: false }, 0.1, 0.5)?.kind, 'ender')
assert.ok(BOT_HEAVY.recruit.ender < BOT_HEAVY.samurai.ender && BOT_HEAVY.samurai.ender < BOT_HEAVY.shogun.ender)
// combat-depth 24-27: bots spend Surge like the player
assert.equal(botSurge('shogun', 0, false, 2, 0), null, 'no meter, no Surge')
assert.equal(botSurge('shogun', 1, false, 2, 0.1), 'strike')
assert.equal(botSurge('shogun', 1, false, 8, 0.1), null, 'too far for a strike')
assert.equal(botSurge('shogun', 3, false, 5, 0.3), 'ultimate')
assert.equal(botSurge('recruit', 3, false, 5, 0.3), null, 'a recruit seldom spends it')
assert.equal(botSurge('samurai', 0, true, 3, 0.4), 'lastBreath')
console.log('bot-combat ok')
