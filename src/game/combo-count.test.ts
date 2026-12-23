import assert from 'node:assert/strict'
import { COMBOS, COMBO_LAST, COMBO_TUNING, blowGap } from './combo.ts'
import { COUNT, countAlpha, countHit, countLeft, countRank, countWord, dropCount, newCount, stepCount } from './combo-count.ts'
import { ORDER } from './elements.ts'

const c = newCount()
assert.equal(countAlpha(c), 0)
countHit(c, 5)
assert.equal(countAlpha(c), 0, 'one hit is no combo')
stepCount(c, 0.4)
countHit(c, 5)
assert.equal(c.hits, 2)
assert.equal(countAlpha(c), 1)
assert.equal(countLeft(c), 1)
stepCount(c, COUNT.window / 2)
assert.ok(Math.abs(countLeft(c) - 0.5) < 1e-9)
countHit(c, 9, true, 3)
assert.deepEqual([c.hits, c.damage, c.finisher], [5, 19, true])
assert.equal(countWord(c), 'Finisher!')
// it runs out, fades and starts again from one
stepCount(c, COUNT.window + 0.01)
assert.ok(c.over === 0 && countLeft(c) === 0)
assert.equal(countWord(c), '19 damage')
stepCount(c, COUNT.fade / 2)
assert.ok(countAlpha(c) > 0 && countAlpha(c) < 1)
stepCount(c, COUNT.fade)
assert.equal(countAlpha(c), 0)
countHit(c, 2)
assert.deepEqual([c.hits, c.damage, c.best], [1, 2, 5])
// a stagger ends it at once
countHit(c, 2)
dropCount(c)
countHit(c, 2)
assert.equal(c.hits, 1)
// chain after chain counts on, for every element: no gap between two blows is longer than the wait
for (const el of ORDER) for (let s = 0; s <= COMBO_LAST; s++) {
  const next = COMBOS[el][(s + 1) % (COMBO_LAST + 1)]
  assert.ok(blowGap(el, s) - COMBOS[el][s].hitAt + next.hitAt + (s < COMBO_LAST ? COMBO_TUNING.grace : 0) < COUNT.window, `${el} ${s}`)
}
assert.equal(countRank(3), '')
assert.equal(countRank(12), 'Great')
console.log('combo-count ok')
