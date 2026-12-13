import assert from 'node:assert/strict'
import { DUEL, duelFoes, foeKey, ladderStart, newDuel, normalizeRounds, parseFoe, ringPush, roundLabel, roundWinner, stepDuel, timeLeft, toWin } from './duel.ts'

assert.equal(toWin(1), 1)
assert.equal(toWin(3), 2)
assert.equal(toWin(5), 3)
assert.equal(normalizeRounds(7), 3)
assert.equal(normalizeRounds(5), 5)
// winners: KO, timeout by health share, draw
assert.equal(roundWinner(0.5, 0, false), 'player')
assert.equal(roundWinner(0, 0.5, false), 'foe')
assert.equal(roundWinner(0.5, 0.4, false), null)
assert.equal(roundWinner(0.5, 0.4, true), 'player')
assert.equal(roundWinner(0.3, 0.4, true), 'foe')
assert.equal(roundWinner(0.4, 0.4, true), 'draw')

// a best of 3: intro, fight, KO, outro, next round, ... won 2-0
const s = newDuel(3)
assert.equal(roundLabel(s), 'Round 1')
assert.equal(stepDuel(s, DUEL.intro, 1, 1), 'hajime')
assert.equal(stepDuel(s, 10, 1, 1), null)
assert.equal(timeLeft(s), 89)
assert.equal(stepDuel(s, 0.1, 0.6, 0), 'round-end')
assert.deepEqual(s.wins, [1, 0])
assert.equal(stepDuel(s, DUEL.outro, 1, 1), 'next')
assert.equal(s.round, 2)
stepDuel(s, DUEL.intro, 1, 1)
// round 2 on time: the foe has more health
assert.equal(stepDuel(s, 99, 0.3, 0.5), 'round-end')
assert.deepEqual(s.wins, [1, 1])
stepDuel(s, DUEL.outro, 1, 1)
assert.equal(roundLabel(s), 'Final round')
stepDuel(s, DUEL.intro, 1, 1)
stepDuel(s, 5, 1, 0)
assert.equal(s.status, 'won')
assert.equal(stepDuel(s, DUEL.outro, 1, 1), null)
assert.equal(s.phase, 'done')
// a best of 1 lost
const one = newDuel(1)
stepDuel(one, DUEL.intro, 1, 1)
stepDuel(one, 1, 0, 0.8)
assert.equal(one.status, 'lost')
// a draw at 1-1 in a best of 3: one more round
const d = newDuel(3)
d.wins = [1, 1]
stepDuel(d, DUEL.intro, 1, 1)
stepDuel(d, 99, 0.5, 0.5)
assert.equal(d.status, 'play')
assert.deepEqual(d.wins, [1, 1])

// ladder carry, ring, foes
assert.equal(ladderStart(1), 1)
assert.ok(Math.abs(ladderStart(0.5) - 0.85) < 1e-9)
assert.equal(ringPush(20), 0)
assert.equal(ringPush(24), 12)
assert.equal(duelFoes([]).length, 4)
assert.equal(duelFoes(['water']).length, 5)
assert.equal(foeKey({ el: 'water', rival: true }), 'rival-water')
assert.deepEqual(parseFoe('rival-air', 'fire'), { el: 'air', rival: true })
assert.deepEqual(parseFoe('nope', 'fire'), { el: 'fire', rival: false })
console.log('duel ok')

// smoothness pass: a duel foe's ordinary blow (bot swing = full damage) stays under hurt.ts's stagger line (22%) on
// the frailest captain (Air, 100 hp) from the hardest hitter (Fire, 24 damage, x1.12 element advantage)
assert.ok(24 * 1.12 * DUEL.foeDamage / 100 < 0.22, 'an ordinary duel blow does not stagger')
