import assert from 'node:assert/strict'
import { GUARD } from './guard.ts'
import {
  DIFFICULTY_ORDER, SKILL, comboLength, dodgeShot, guardPlan, normalizeDifficulty, pickRivalCore, reactionTime, shotThreat, wantsFlight,
} from './bot-skill.ts'

// harder = faster and better at everything, and never different damage (there is no damage field at all)
for (let i = 1; i < DIFFICULTY_ORDER.length; i++) {
  const a = SKILL[DIFFICULTY_ORDER[i - 1]]
  const b = SKILL[DIFFICULTY_ORDER[i]]
  assert.ok(b.react < a.react)
  assert.ok(b.guardChance > a.guardChance && b.parryChance > a.parryChance && b.dodgeChance > a.dodgeChance)
  assert.ok(b.comboMax >= a.comboMax && b.bendThink < a.bendThink && b.flyChance >= a.flyChance)
  assert.ok(b.blunder <= a.blunder)
  assert.ok(!('damage' in b))
}
assert.equal(normalizeDifficulty('shogun'), 'shogun')
assert.equal(normalizeDifficulty('easy'), 'samurai')
assert.equal(normalizeDifficulty(undefined), 'samurai')
assert.equal(reactionTime(SKILL.samurai, 0), SKILL.samurai.react)

// guard: too slow to react = no guard; a parry press lands inside the parry window before the hit
const sh = SKILL.shogun
assert.equal(guardPlan(SKILL.recruit, 0.2, [0, 0, 0]), null) // recruit reacts in 0.26+
assert.equal(guardPlan(sh, 0.3, [0, 0.99, 0]), null) // chose not to guard
const parry = guardPlan(sh, 0.4, [0, 0, 0])!
assert.ok(parry)
assert.ok(0.4 - parry.pressIn > 0 && 0.4 - parry.pressIn <= GUARD.parryWindow)
assert.ok(parry.releaseIn > 0.4)
const block = guardPlan(sh, 0.6, [0, 0, 0.99])!
assert.ok(0.6 - block.pressIn > GUARD.parryWindow) // early press: block only
// a press can never come before the bot could react
const late = guardPlan(sh, 0.2, [1, 0, 0])!
assert.ok(late === null || late.pressIn >= reactionTime(sh, 1))

// shots: coming straight at the bot from 10 m at 20 m/s arrives in 0.5 s
assert.deepEqual(shotThreat({ rx: 0, rz: 10, vx: 0, vz: -20, reach: 1 }), { t: 0.5, miss: 0 })
assert.equal(shotThreat({ rx: 0, rz: 10, vx: 0, vz: 20, reach: 1 }), null) // going away
assert.equal(shotThreat({ rx: 5, rz: 10, vx: 0, vz: -20, reach: 1 }), null) // passes 5 m wide
// a bot slightly to the right (shot passes on its left) rolls right, away from the line
const d = dodgeShot(sh, { rx: -0.5, rz: 10, vx: 0, vz: -20, reach: 1.2 }, [0, 0])!
assert.ok(d && Math.abs(Math.hypot(d.x, d.z) - 1) < 1e-9)
assert.ok(d.x > 0.99)
assert.equal(dodgeShot(SKILL.recruit, { rx: 0, rz: 4, vx: 0, vz: -20, reach: 1 }, [0, 0]), null) // 0.2 s: too fast for a recruit
assert.equal(dodgeShot(sh, { rx: 0, rz: 40, vx: 0, vz: -20, reach: 1 }, [0, 0]), null) // 2 s away: not yet

// combos and flight
assert.equal(comboLength(SKILL.recruit, 0), 1)
assert.equal(comboLength(SKILL.recruit, 1), 2)
assert.equal(comboLength(sh, 1), 4)
assert.equal(wantsFlight(SKILL.recruit, 80, true, 0), false)
assert.equal(wantsFlight(sh, 80, true, 0.1), true)
assert.equal(wantsFlight(sh, 80, false, 0.1), false)
assert.equal(wantsFlight(sh, 20, true, 0.1), false)

// weakest core: only switch for a clearly weaker one; recruits keep the nearest
const cores = [{ id: 'fire', hp: 0.9 }, { id: 'air', hp: 0.3 }]
assert.equal(pickRivalCore(sh, 'fire', cores, 0.5), 'air')
assert.equal(pickRivalCore(SKILL.recruit, 'fire', cores, 0.5), 'fire')
assert.equal(pickRivalCore(sh, 'fire', [{ id: 'fire', hp: 0.5 }, { id: 'air', hp: 0.4 }], 0.5), 'fire')

console.log('bot skill tests passed')
