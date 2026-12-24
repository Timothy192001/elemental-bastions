// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/combat-siege/pace.test.ts
import assert from 'node:assert/strict'
import { PACE, PaceKeeper } from './pace.ts'

const run = (p: PaceKeeper, dt: number, seconds: number): number => {
  let n = 0
  for (let t = 0; t < seconds; t += dt) if (p.frame(dt)) n++
  return n
}

const good = new PaceKeeper('high')
assert.equal(run(good, 1 / 60, 60), 0, 'smooth frames cost nothing')
assert.equal(good.tier, 'high')
for (let i = 0; i < 40; i++) good.frame(1) // loading pictures, a tab come back
assert.equal(good.tier, 'high', 'a hitch is not a rate')
for (let i = 0; i < 600; i++) good.frame(i % 4 ? 1 / 60 : 1 / 30)
assert.equal(good.tier, 'high', 'one slow frame in four is paid back')

const capped = new PaceKeeper('high', true)
run(capped, 1 / 30, 60)
assert.deepEqual([capped.tier, capped.lean], ['low', false], 'thirty a second is little, but steady')

const slow = new PaceKeeper('high')
assert.equal(run(slow, 1 / 24, PACE.after * 4 + 1), 3, 'high, medium, low, lean: and then no more')
assert.equal(slow.tier, 'low')
assert.equal(slow.lean, true)
run(slow, 1 / 60, 30)
assert.equal(slow.lean, true, 'nothing comes back within a fight')

assert.equal(new PaceKeeper('high', true).tier, 'medium', 'a phone never gets the most')
assert.equal(new PaceKeeper('low', true).tier, 'low')
const under = new PaceKeeper('high')
assert.equal(under.under('high'), false)
assert.equal(under.under('low'), true)
assert.equal(under.under('medium'), false, 'it follows the game down, not up')
assert.equal(under.frame(Number.NaN), false)
console.log('combat-siege: pace ok')
