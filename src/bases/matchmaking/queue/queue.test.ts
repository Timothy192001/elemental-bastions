// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/matchmaking/queue/queue.test.ts
import assert from 'node:assert/strict'
import { DIFFICULTY_NAMES } from '../../../game/bot-skill.ts'
import { FACTION_IDS } from '../../core/index.ts'
import {
  AI_BASE_NAMES, AI_SPREAD, QUEUE, QueueSession, aiSkillFor, clockText, createMatchQueue, estimateWait, pickAiBase,
  queueText, quietReason, searchingLabel, waitLabel, type Rival,
} from './index.ts'
import { DIFFICULTY_LABEL, FACTION_CSS } from './styles.ts'

const rival: Rival = { id: 'r1', name: 'Bramble', rating: 512, faction: 'tide' }

// the expected wait: unknown with nobody there, the middle of the recent ones, shorter in a crowd, within bounds
assert.equal(estimateWait(null), null)
assert.equal(estimateWait({ searching: 0, recentWaits: [5, 6] }), null)
assert.equal(estimateWait({ searching: NaN }), null)
assert.equal(estimateWait({ searching: 4 }), QUEUE.typical / 2)
assert.equal(estimateWait({ searching: 4, recentWaits: [90, 10, 40] }), 20)
assert.equal(estimateWait({ searching: 4, recentWaits: [100, 10, 30, 50] }), 20)
assert.equal(estimateWait({ searching: 4, recentWaits: [NaN, -5, 40, Infinity] }), 20)
assert.equal(estimateWait({ searching: 500, recentWaits: [10] }), QUEUE.shortest)
assert.equal(estimateWait({ searching: 1, recentWaits: [9999] }), QUEUE.longest)

// quiet: each reason at its own time and not before
assert.equal(quietReason(null, QUEUE.unknownAfter - 0.1), null)
assert.equal(quietReason(null, QUEUE.unknownAfter), 'unknown')
assert.equal(quietReason({ searching: 0 }, QUEUE.quietAfter - 0.1), null)
assert.equal(quietReason({ searching: 0 }, QUEUE.quietAfter), 'empty')
assert.equal(quietReason({ searching: 1, recentWaits: [120] }, QUEUE.quietAfter), 'long')
const busy = { searching: 4, recentWaits: [40] } // 20 s
assert.equal(quietReason(busy, 29.9), null)
assert.equal(quietReason(busy, 30), 'overdue')
assert.equal(quietReason({ searching: 50 }, QUEUE.patience - 0.1), null)
assert.equal(quietReason({ searching: 50 }, QUEUE.patience), 'overdue')

// a visit: the timer runs on the clock, also over a long gap; the offer comes once and stays
{
  const s = new QueueSession()
  assert.equal(s.elapsed(9000), 0)
  assert.equal(s.takeAi(0), false)
  assert.equal(s.start(1000), true)
  assert.equal(s.start(2000), false)
  assert.equal(s.elapsed(500), 0)
  assert.equal(s.elapsed(91_000), 90)
  s.update({ searching: 0 })
  assert.equal(s.tick(3900), false)
  assert.equal(s.tick(4000), true)
  assert.equal(s.tick(4200), false)
  s.update(busy)
  s.tick(4400)
  assert.equal(s.offer, 'empty')
  // still searching: a rival found now is taken, and nothing after it is
  assert.equal(s.found(rival, 6000), true)
  assert.equal(s.elapsed(60_000), 5)
  for (const act of [s.takeAi(7000), s.cancel(7000), s.lost(7000), s.found(rival, 7000), s.start(7000), s.update(busy)]) assert.equal(act, false)
  assert.deepEqual(queueText(s), { title: 'Rival found', line: 'Bramble, 512 trophies' })
}

// the AI base can be attacked at once; a rival found a moment later is turned away
{
  const s = new QueueSession()
  s.start(0)
  assert.equal(s.takeAi(1), true)
  assert.equal(s.phase, 'ai')
  assert.equal(s.found(rival, 2), false)
  assert.equal(s.rival, null)
}

// a lost connection offers the AI base; from there: search again, attack, or cancel
{
  const s = new QueueSession()
  s.start(0)
  assert.equal(s.lost(4000), true)
  assert.equal(s.offer, 'offline')
  assert.equal(s.elapsed(20_000), 4)
  assert.equal(s.found(rival, 5000), false)
  assert.equal(s.start(30_000), true)
  assert.equal(s.offer, null)
  assert.equal(s.elapsed(31_000), 1)
  s.lost(32_000)
  assert.equal(s.cancel(33_000), true)
  assert.equal(s.takeAi(34_000), false)
}

// the AI base: as strong as the rating asks, near it, never of the player's own faction, the same for the same seed
assert.deepEqual([-5, 0, 399, 400, 1299, 1300, 2599, 2600, 9000].map(aiSkillFor),
  ['recruit', 'recruit', 'recruit', 'samurai', 'samurai', 'shogun', 'shogun', 'master', 'master'])
for (const own of FACTION_IDS) {
  const seen = new Set<string>()
  for (let seed = 0; seed < 200; seed++) {
    const b = pickAiBase(1000, seed, own)
    assert.deepEqual(b, pickAiBase(1000, seed, own))
    assert.notEqual(b.faction, own)
    assert.ok(Math.abs(b.rating - 1000) <= AI_SPREAD)
    assert.ok(AI_BASE_NAMES[b.faction].includes(b.name))
    seen.add(b.faction)
  }
  assert.equal(seen.size, 3)
}
for (let seed = 0; seed < 50; seed++) assert.ok(pickAiBase(0, seed).rating >= 0)
assert.equal(pickAiBase(NaN, 1).skill, 'recruit')
const names = Object.values(AI_BASE_NAMES).flat()
assert.equal(new Set(names).size, names.length)

// words
assert.deepEqual([0, 7.9, 60, 754].map(clockText), ['0:00', '0:07', '1:00', '12:34'])
assert.equal(waitLabel(null, 0), 'Checking')
assert.equal(waitLabel({ searching: 0 }, 0), 'Unknown')
assert.equal(waitLabel(busy, 0), 'About 20 s')
assert.equal(waitLabel(busy, 31), 'Longer than usual')
assert.equal(waitLabel({ searching: 500 }, 0), 'About 5 s')
assert.equal(waitLabel({ searching: 1, recentWaits: [73] }, 0), 'About 1 min')
assert.equal(waitLabel({ searching: 1, recentWaits: [900] }, 0), 'About 3 min')
assert.deepEqual([null, { searching: 3 }, { searching: -1 }].map(searchingLabel), ['Checking', '3', '0'])

// the overlay names the levels as the game does, and every faction has a colour; importing it needs no page
assert.deepEqual(DIFFICULTY_LABEL, DIFFICULTY_NAMES)
for (const f of FACTION_IDS) assert.match(FACTION_CSS[f], /^#[0-9a-f]{6}$/)
assert.equal(typeof createMatchQueue, 'function')

console.log('queue.test.ts: all passed')
