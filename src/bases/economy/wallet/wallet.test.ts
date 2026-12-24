// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/economy/wallet/wallet.test.ts
import assert from 'node:assert/strict'
import {
  HISTORY_SIZE,
  MAX_BALANCE,
  REASON_LENGTH,
  canAfford,
  credit,
  deserializeWallet,
  newWallet,
  normalizeWallet,
  serializeWallet,
  spend,
  storageCaps,
  type Amounts,
  type Balances,
  type Wallet,
} from './index.ts'

const held = (w: Wallet): Balances => ({ gold: w.gold, essence: w.essence, shards: w.shards })
/** A result that must have gone through. */
function done<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  assert.equal(result.ok, true)
  return result as Extract<T, { ok: true }>
}
const start = newWallet({ gold: 250, essence: 50, shards: 10 })

// A new wallet.
assert.deepEqual(held(newWallet()), { gold: 0, essence: 0, shards: 0 })
assert.deepEqual(start.history, [])
assert.throws(() => newWallet({ gold: -1 }))

// Credit: a new wallet, the old one untouched.
const paid = done(credit(start, { gold: 100, shards: 5 }, 'quest', 1))
assert.deepEqual(held(paid.wallet), { gold: 350, essence: 50, shards: 15 })
assert.deepEqual(held(start), { gold: 250, essence: 50, shards: 10 })
assert.deepEqual(paid.wallet.history, [
  { seq: 1, kind: 'credit', amounts: { gold: 100, essence: 0, shards: 5 }, reason: 'quest' },
])

// Spend, down to exactly nothing.
const bought = done(spend(paid.wallet, { gold: 350, essence: 50 }, 'watchtower'))
assert.deepEqual(held(bought.wallet), { gold: 0, essence: 0, shards: 15 })
assert.deepEqual(bought.wallet.history.at(-1), {
  seq: 2, kind: 'spend', amounts: { gold: 350, essence: 50, shards: 0 }, reason: 'watchtower',
})

// Too dear in one currency: nothing at all is taken.
assert.equal(canAfford(start, { gold: 250, essence: 50 }), true)
assert.equal(canAfford(start, { gold: 100, essence: 51 }), false)
const refused = spend(start, { gold: 100, essence: 80 }, 'forge')
assert.deepEqual(refused, {
  ok: false, wallet: start, error: 'insufficient-funds', missing: { gold: 0, essence: 30, shards: 0 },
})
assert.equal(refused.wallet, start)

// Shards buy looks only.
const cheat = spend(start, { gold: 1, shards: 1 }, 'faster walls')
assert.deepEqual(cheat, { ok: false, wallet: start, error: 'shards-not-cosmetic' })
const robe = done(spend(start, { shards: 10 }, 'robe dye', 'cosmetic'))
assert.equal(robe.wallet.shards, 0)

// Broken amounts change nothing, either way.
const broken: unknown[] = [
  { gold: -1 }, { gold: NaN }, { gold: Infinity }, { gold: 1.5 }, { gold: MAX_BALANCE + 1 }, { gold: '5' },
  { gold: 5, essence: -1 }, { gems: 5 }, null, [], 7,
]
for (const b of broken) {
  const amounts = b as Amounts
  assert.equal(canAfford(start, amounts), false)
  assert.deepEqual(spend(start, amounts, 'x', 'cosmetic'), { ok: false, wallet: start, error: 'invalid-amount' })
  assert.deepEqual(credit(start, amounts, 'x', 1), { ok: false, wallet: start, error: 'invalid-amount' })
}

// Nothing moved, nothing written down.
assert.equal(spend(start, {}, 'free').wallet, start)
assert.equal(credit(start, { gold: 0 }, 'none', 1).wallet, start)

// Caps grow with the base's level; a level that makes no sense is level 1.
assert.deepEqual(storageCaps(1), { gold: 1000, essence: 200, shards: MAX_BALANCE })
for (let l = 1; l < 100; l++) {
  assert.ok(storageCaps(l + 1).gold > storageCaps(l).gold)
  assert.ok(storageCaps(l + 1).essence > storageCaps(l).essence)
}
for (const l of [0, -3, NaN, Infinity]) assert.deepEqual(storageCaps(l), storageCaps(1))
assert.equal(storageCaps(1e300).gold, MAX_BALANCE)

// A credit stops at the cap and says what was lost; the history holds what really came in.
const full = done(credit(start, { gold: 900, essence: 10, shards: 5000 }, 'raid', 1))
assert.deepEqual(held(full.wallet), { gold: 1000, essence: 60, shards: 5010 })
assert.deepEqual(full.added, { gold: 750, essence: 10, shards: 5000 })
assert.deepEqual(full.lost, { gold: 150, essence: 0, shards: 0 })
assert.deepEqual(full.wallet.history.at(-1)?.amounts, full.added)
assert.equal(credit(full.wallet, { gold: 1 }, 'raid', 1).wallet, full.wallet)
assert.equal(credit(full.wallet, { gold: 1 }, 'raid', 2).wallet.gold, 1001)

// Already over the cap: kept, not grown, and still spendable.
const rich = newWallet({ gold: 5000 })
assert.equal(credit(rich, { gold: 10 }, 'raid', 1).wallet.gold, 5000)
assert.equal(spend(rich, { gold: 10 }, 'fence').wallet.gold, 4990)

// No overflow at the very top.
const top = done(credit(newWallet({ shards: MAX_BALANCE - 1 }), { shards: MAX_BALANCE }, 'gift', 1))
assert.equal(top.wallet.shards, MAX_BALANCE)
assert.equal(top.lost.shards, MAX_BALANCE - 1)

// The history keeps the newest entries only, and its count goes on.
let busy = newWallet()
for (let i = 0; i < HISTORY_SIZE + 7; i++) busy = credit(busy, { gold: 1 }, `day ${i}`, 1).wallet
assert.equal(busy.history.length, HISTORY_SIZE)
assert.equal(busy.history[0].seq, 8)
assert.equal(busy.history.at(-1)?.seq, HISTORY_SIZE + 7)
assert.equal(credit(start, { gold: 1 }, 'x'.repeat(500), 1).wallet.history[0].reason.length, REASON_LENGTH)

// Nothing about a wallet can be changed from outside.
assert.throws(() => { (busy as Balances).gold = 9 })
assert.throws(() => { (busy.history as unknown[]).push(1) })
assert.throws(() => { (busy.history[0].amounts as Balances).gold = 9 })

// Round trip, history included, and it carries on from there.
for (const w of [newWallet(), start, bought.wallet, busy, top.wallet]) {
  assert.deepEqual(deserializeWallet(serializeWallet(w)), w)
}
const back = deserializeWallet(serializeWallet(busy))
assert.ok(back)
assert.equal(credit(back as Wallet, { gold: 1 }, 'next', 1).wallet.history.at(-1)?.seq, HISTORY_SIZE + 8)
assert.throws(() => { (back as Balances).gold = 9 })

// Not a wallet: null, no throw.
for (const bad of ['', '{"gold":', 'null', '7', '[]', '{}', '"gold"']) assert.equal(deserializeWallet(bad), null, bad)

// Damaged fields are made safe one by one; the good history entry stays.
const good = { seq: 3, kind: 'spend', amounts: { gold: 1, essence: 0, shards: 0 }, reason: 'ok' }
assert.deepEqual(
  normalizeWallet({
    gold: -5, essence: 12.9, shards: 1e300,
    history: [null, { ...good, kind: 'steal' }, { ...good, amounts: { gold: -1 } }, good, good, { ...good, seq: MAX_BALANCE }],
  }),
  { gold: 0, essence: 12, shards: MAX_BALANCE, history: [good] },
)
assert.deepEqual(normalizeWallet({ gold: NaN, essence: '9' }), newWallet())

// The bases save's own resources read as a wallet.
assert.deepEqual(normalizeWallet({ gold: 250, essence: 50 }), newWallet({ gold: 250, essence: 50 }))

console.log('bases wallet: ok')
