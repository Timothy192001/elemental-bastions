// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/arena-tournament-ladder/arena-tournament-ladder.test.ts
// The ladder's rules, its save, and the draw that names the foe. The page and the running game: lab/check.cjs.
import assert from 'node:assert/strict'
import { ARENA_DIFFICULTIES, arenaConfig } from '../../bases/arena-gate/index.ts'
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { arenaFight } from '../../bases/integration/stage2/fights.ts'
import { givenDraw } from './ladder.ts'
import {
  BOUTS, TIERS, challengers, drawFor, foeOf, hasTrophy, isChampion, isOpen, nextBout, readWon, resultLine, stakes, stepBout, winBout, writeWon,
  type Won,
} from './rules.ts'

// four houses, each harder than the last, three sizes and three medals each
assert.deepEqual(TIERS.map((t) => t.house), ['tide', 'stone', 'flame', 'gale'])
assert.deepEqual(TIERS.map((t) => t.difficulty), [...ARENA_DIFFICULTIES])
assert.equal(new Set(BOUTS.map((b) => b.id)).size, 12)
for (const t of TIERS) assert.deepEqual(BOUTS.filter((b) => b.tier === t).map((b) => [b.mode, b.medal]), [['1v1', 'bronze'], ['2v2', 'silver'], ['3v3', 'gold']])

// climbed one after the other, with a trophy at the end of each tier
let won: Won = []
BOUTS.forEach((b, i) => {
  assert.equal(nextBout(won), b)
  BOUTS.forEach((x, k) => assert.equal(isOpen(won, x), k <= i, `${x.id} with ${i} won`))
  for (const x of BOUTS.slice(i + 1)) {
    assert.equal(winBout(won, x), won, 'a locked bout wins nothing')
    assert.match(stakes(won, x), /^Locked\. Win /)
  }
  const after = winBout(won, b)
  assert.equal(after.length, i + 1)
  assert.equal(winBout(after, b), after, 'a medal is won once')
  assert.equal(hasTrophy(won, b.tier.house), false)
  assert.equal(hasTrophy(after, b.tier.house), b.mode === '3v3')
  const line = resultLine(won, after, b, true)
  assert.equal(/trophy won/.test(line), b.mode === '3v3' && i < 11, line)
  assert.match(resultLine(after, after, b, true), /won again/)
  assert.match(resultLine(won, won, b, false), /still to be won/)
  won = after
})
assert.ok(isChampion(won) && !isChampion(won.slice(1)))
assert.equal(stepBout(BOUTS[0], -1), BOUTS[11])
assert.equal(stepBout(BOUTS[11], 1), BOUTS[0])

// the foe is never of the player's own element, and the base's draw gives just that one
for (const own of FACTION_IDS) {
  for (const b of BOUTS) {
    const foe = foeOf(b, own)
    assert.notEqual(foe, own)
    if (own !== b.tier.house) assert.equal(foe, b.tier.house)
    const c = challengers(b, own)
    assert.ok(c.line && c.names && !/undefined/.test(c.names))
  }
  for (const foe of FACTION_IDS) {
    if (foe === own) continue
    const random = Math.random
    // (as stage2/in-game.ts draws it)
    givenDraw(drawFor(own, foe), () => {
      assert.equal(arenaFight(arenaConfig('2v2', 'master', own), makeRng(Math.floor(Math.random() * 2 ** 32))).foe, foe)
      assert.equal(Math.random, random, 'only the first draw is given')
    })
    assert.equal(Math.random, random)
  }
}
const random = Math.random
assert.throws(() => givenDraw(0.5, () => { throw new Error('no match') }))
assert.equal(Math.random, random, 'also when nothing drew')

// the save: there and back, and nothing damaged comes in
assert.deepEqual(readWon(writeWon(won)), won)
for (const bad of [null, '', '{', '[]', '7', '{"version":2,"won":["tide-1v1"]}', '{"version":1,"won":"tide-1v1"}']) assert.deepEqual(readWon(bad), [], String(bad))
assert.deepEqual(readWon('{"version":1,"won":["tide-2v2","tide-1v1","tide-1v1",4,"moon-1v1"]}'), ['tide-1v1', 'tide-2v2'])

console.log('arena-tournament-ladder: ok')
