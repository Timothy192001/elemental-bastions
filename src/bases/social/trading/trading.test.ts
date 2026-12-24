// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/social/trading/trading.test.ts
import assert from 'node:assert/strict'
import { CATALOG } from '../../../shop/catalog.ts'
import { normalizeShop, redeem } from '../../../shop/economy.ts'
import { makeRng } from '../../core/index.ts'
import {
  NOTHING, PROBLEM_TEXT, TRADING, act, addGoods, bagOf, cleanName, createTradeDesk, createTradePanel, goodsFromShop, isOpen,
  newLedger, normalizeGoods, openTrade, openTradeOf, playerLeft, recoverLedger, setBag, tickTrades, tradeInShop, tradeOf,
  tradeWarnings, viewTrade, warningText, worthOf, type Goods, type Ledger, type TradeAction, type TradeProblem, type TradeRules,
} from './index.ts'

assert.equal(typeof createTradePanel, 'function', 'the index loads without a page')

const goods = (looks: string[], gold = 0, essence = 0): Goods => ({ looks, resources: { gold, essence } })
const ANN = { id: 'ann', name: 'Ann' }
const BO = { id: 'bo', name: 'Bo' }
const OPEN: TradeRules = { ...TRADING, resources: true }
const LONG = TRADING.reviewMs

/** Everything there is, in bags and in escrow, sorted: no trade may ever change it. */
function all(l: Ledger): { looks: string[]; gold: number; essence: number } {
  const held = [...Object.values(l.bags), ...Object.values(l.trades).filter(isOpen).flatMap((t) => t.sides.map((s) => s.offer))]
  return {
    looks: held.flatMap((g) => g.looks).sort(),
    gold: held.reduce((n, g) => n + g.resources.gold, 0),
    essence: held.reduce((n, g) => n + g.resources.essence, 0),
  }
}
const same = (a: Goods, b: Goods): void => assert.deepEqual({ ...a, looks: [...a.looks].sort() }, { ...b, looks: [...b.looks].sort() })

const bagAnn = goods(['flame-cinder', 'flame-dawn', 'gale-lark'], 100, 20)
const bagBo = goods(['tide-moon', 'tide-coral', 'gale-lark'], 50, 5)
function table(rules: TradeRules = TRADING): { l: Ledger; go(who: string, a: TradeAction, now?: number): TradeProblem | null; rev(): number } {
  let l = setBag(setBag(newLedger(), 'ann', bagAnn), 'bo', bagBo)
  l = openTrade(l, 't', ANN, BO, 0).ledger
  const box = {
    get l() { return l },
    set l(v: Ledger) { l = v },
    go(who: string, a: TradeAction, now = 0): TradeProblem | null {
      const was = l
      const r = act(l, 't', who, a, now, rules)
      if (r.problem) assert.equal(r.ledger, was, 'a refused action changes nothing')
      assert.deepEqual(all(r.ledger), all(was), 'nothing is lost or made')
      l = r.ledger
      return r.problem
    },
    rev: () => tradeOf(l, 't')!.rev,
  }
  return box
}
type Table = ReturnType<typeof table>
function toReview(t: Table, at = 0): void {
  assert.equal(t.go('ann', { do: 'ready', rev: t.rev() }, at), null)
  assert.equal(t.go('bo', { do: 'ready', rev: t.rev() }, at), null)
  assert.equal(tradeOf(t.l, 't')!.phase, 'review')
}

// ---- both confirm: it changes hands; one alone does nothing
{
  const t = table()
  assert.equal(t.go('ann', { do: 'put', look: 'flame-cinder' }), null)
  assert.deepEqual(bagOf(t.l, 'ann').looks, ['flame-dawn', 'gale-lark'], 'in escrow, no longer in the bag')
  assert.equal(t.go('bo', { do: 'put', look: 'tide-moon' }), null)
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, LONG), 'not-now', 'no confirm before the review')
  toReview(t)
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, LONG - 1), 'too-soon')
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, LONG), null)
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, LONG), null, 'twice by one is still one')
  assert.equal(tradeOf(t.l, 't')!.phase, 'review')
  assert.ok(!bagOf(t.l, 'bo').looks.includes('flame-cinder') && !bagOf(t.l, 'ann').looks.includes('tide-moon'))
  assert.equal(t.go('bo', { do: 'confirm', rev: t.rev() }, LONG), null)
  assert.equal(tradeOf(t.l, 't')!.phase, 'done')
  same(bagOf(t.l, 'ann'), goods(['flame-dawn', 'gale-lark', 'tide-moon'], 100, 20))
  same(bagOf(t.l, 'bo'), goods(['tide-coral', 'gale-lark', 'flame-cinder'], 50, 5))
  for (const a of [{ do: 'cancel' }, { do: 'edit' }, { do: 'confirm', rev: t.rev() }, { do: 'put', look: 'flame-dawn' }] as TradeAction[]) {
    assert.equal(t.go('ann', a, LONG), 'finished')
  }
}

// ---- every other end gives everything back, from every step of the way
const ends: Record<string, (l: Ledger) => Ledger> = {
  cancel: (l) => act(l, 't', 'bo', { do: 'cancel' }, LONG).ledger,
  left: (l) => playerLeft(l, 'ann', LONG),
  timeout: (l) => tickTrades(l, LONG + TRADING.idleMs),
  restart: (l) => recoverLedger(JSON.parse(JSON.stringify(l)) as Ledger, LONG),
}
for (const [how, end] of Object.entries(ends)) {
  for (const step of ['offer', 'one ready', 'review', 'one confirmed']) {
    const t = table(OPEN)
    t.go('ann', { do: 'put', look: 'flame-cinder' })
    t.go('ann', { do: 'resources', resources: { gold: 40, essence: 20 } })
    t.go('bo', { do: 'put', look: 'tide-moon' })
    if (step === 'one ready') t.go('ann', { do: 'ready', rev: t.rev() })
    else if (step !== 'offer') toReview(t)
    if (step === 'one confirmed') assert.equal(t.go('bo', { do: 'confirm', rev: t.rev() }, LONG), null)
    const l = end(t.l)
    same(bagOf(l, 'ann'), bagAnn)
    same(bagOf(l, 'bo'), bagBo)
    assert.equal(tradeOf(l, 't')!.phase, 'cancelled', `${how} at ${step}`)
    assert.equal(openTradeOf(l, 'ann'), null)
    same(bagOf(act(l, 't', 'ann', { do: 'cancel' }, LONG).ledger, 'ann'), bagAnn)
  }
}

// ---- the quick swap: a change after "ready" undoes it, and an answer to an older offer does not count
{
  const t = table()
  t.go('ann', { do: 'put', look: 'flame-cinder' })
  t.go('bo', { do: 'put', look: 'tide-coral' })
  const seen = t.rev()
  assert.equal(t.go('ann', { do: 'ready', rev: seen }), null)
  assert.equal(t.go('bo', { do: 'take', look: 'tide-coral' }), null)
  assert.equal(tradeOf(t.l, 't')!.sides[0].ready, false)
  assert.equal(t.go('ann', { do: 'ready', rev: seen }), 'changed')
  t.go('bo', { do: 'put', look: 'tide-coral' })
  toReview(t)
  const reviewed = t.rev()
  assert.equal(t.go('bo', { do: 'take', look: 'tide-coral' }), 'not-now', 'the offers are frozen in the review')
  assert.equal(t.go('ann', { do: 'confirm', rev: reviewed }, LONG), null)
  // back to the table after her confirm, swap the good look for a cheap one
  assert.equal(t.go('bo', { do: 'edit' }, LONG), null)
  t.go('bo', { do: 'take', look: 'tide-coral' }, LONG)
  t.go('bo', { do: 'put', look: 'tide-moon' }, LONG)
  toReview(t, LONG)
  assert.deepEqual(tradeOf(t.l, 't')!.sides.map((s) => s.confirmed), [false, false], 'her confirm is gone')
  assert.equal(t.go('ann', { do: 'confirm', rev: reviewed }, 2 * LONG), 'changed')
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, 2 * LONG - 1), 'too-soon', 'and she gets the full time again')
  const w = tradeWarnings(tradeOf(t.l, 't')!, 'ann')
  assert.deepEqual(w, [{ kind: 'changed', gone: ['tide-coral'], added: ['tide-moon'], less: false }])
  assert.match(warningText(w[0]), /Gone: Coral Deep\. New: Moonwater\./)
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, 2 * LONG), 'risk')
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev(), risk: true }, 2 * LONG), null)
  assert.deepEqual(tradeWarnings(tradeOf(t.l, 't')!, 'bo'), [], 'hers did not change')
}

// ---- one-sided and uneven trades are said out loud, to the one who loses by them
{
  const t = table()
  t.go('ann', { do: 'put', look: 'flame-dawn' })
  toReview(t)
  assert.deepEqual(tradeWarnings(tradeOf(t.l, 't')!, 'ann'), [{ kind: 'nothing-back' }])
  assert.deepEqual(tradeWarnings(tradeOf(t.l, 't')!, 'bo'), [])
  t.go('ann', { do: 'edit' })
  t.go('bo', { do: 'put', look: 'tide-moon' })
  toReview(t)
  assert.deepEqual(tradeWarnings(tradeOf(t.l, 't')!, 'ann').map((w) => w.kind), ['changed', 'uneven'])
}
assert.equal(worthOf(goods(['flame-cinder', 'flame-plate'])), 120 + 12 * 25)

// ---- what cannot be offered
{
  const t = table()
  assert.equal(t.go('ann', { do: 'put', look: 'tide-moon' }), 'not-owned')
  assert.equal(t.go('ann', { do: 'put', look: 'nonsense' }), 'not-owned')
  assert.equal(t.go('ann', { do: 'put', look: 'gale-lark' }), 'they-have-it')
  assert.deepEqual(viewTrade(t.l, 't', 'ann', 0)!.theyHave, ['gale-lark'])
  assert.equal(t.go('ann', { do: 'take', look: 'flame-cinder' }), 'not-owned')
  t.go('ann', { do: 'put', look: 'flame-cinder' })
  assert.equal(t.go('ann', { do: 'put', look: 'flame-cinder' }), 'not-owned', 'not twice')
  assert.equal(t.go('ann', { do: 'resources', resources: { gold: 1, essence: 0 } }), 'looks-only', 'looks only at first')
  assert.equal(table().go('ann', { do: 'ready', rev: 0 }), 'empty')
  assert.equal(t.go('cy', { do: 'cancel' }), 'not-yours')
  for (const junk of [null, {}, { do: 'win' }, 7]) assert.equal(t.go('ann', junk as unknown as TradeAction), 'bad-action')
  assert.equal(act(t.l, 'constructor', 'ann', { do: 'cancel' }, 0).problem, 'no-trade')
  const small = { ...TRADING, maxLooks: 1 }
  assert.equal(act(t.l, 't', 'ann', { do: 'put', look: 'flame-dawn' }, 0, small).problem, 'full')
}

// ---- gold and essence, once they are opened
{
  const t = table(OPEN)
  const give = (gold: number, essence = 0): TradeProblem | null => t.go('ann', { do: 'resources', resources: { gold, essence } })
  for (const n of [-1, 0.5, NaN, Infinity]) assert.equal(give(n), 'bad-action')
  assert.equal(give(101), 'too-much')
  assert.equal(give(100, 5), null)
  assert.equal(give(30), null)
  assert.deepEqual(bagOf(t.l, 'ann').resources, { gold: 70, essence: 20 })
  t.go('bo', { do: 'put', look: 'tide-moon' })
  toReview(t)
  assert.equal(t.go('ann', { do: 'confirm', rev: t.rev() }, LONG), null)
  assert.equal(t.go('bo', { do: 'confirm', rev: t.rev(), risk: true }, LONG), null)
  assert.deepEqual([bagOf(t.l, 'ann').resources.gold, bagOf(t.l, 'bo').resources.gold], [70, 80])
}

// ---- opening
{
  const { l } = table()
  assert.equal(openTrade(l, 'u', ANN, ANN, 0).problem, 'self')
  assert.equal(openTrade(l, 'u', ANN, { id: 'cy', name: 'Cy' }, 0).problem, 'unknown-player')
  const three = setBag(l, 'cy', NOTHING)
  assert.equal(openTrade(three, 'u', { id: 'cy', name: 'Cy' }, BO, 0).problem, 'busy')
  assert.equal(setBag(l, 'ann', bagAnn), l, 'no new bag during a trade')
  const over = act(l, 't', 'ann', { do: 'cancel' }, 0).ledger
  assert.equal(openTrade(over, 't', ANN, BO, 0).problem, 'id-taken')
  assert.equal(openTrade(over, 'u', ANN, BO, 0).problem, null)
  assert.equal(tickTrades(over, TRADING.keepMs - 1), over)
  assert.equal(tradeOf(tickTrades(over, TRADING.keepMs), 't'), null)
  // even an id like this keeps its goods
  let odd = setBag(setBag(newLedger(), '__proto__', bagAnn), 'bo', bagBo)
  odd = openTrade(odd, 't', { id: '__proto__', name: '' }, BO, 0).ledger
  odd = act(odd, 't', '__proto__', { do: 'put', look: 'flame-dawn' }, 0).ledger
  same(bagOf(act(odd, 't', 'bo', { do: 'cancel' }, 0).ledger, '__proto__'), bagAnn)
}
assert.equal(cleanName('  A\u202Enn\u200B \n x'), 'Ann x')
assert.equal(cleanName('\u200B'), 'Player')
assert.equal(normalizeGoods({ looks: ['flame-cinder', 'flame-cinder', 'x'], resources: { gold: -4, essence: 1 } }).looks.length, 1)
assert.deepEqual(normalizeGoods(null), NOTHING)

// ---- somebody came by the look elsewhere before the last confirm: called off, not swallowed
{
  const t = table()
  t.go('ann', { do: 'put', look: 'flame-cinder' })
  t.go('bo', { do: 'put', look: 'tide-moon' })
  toReview(t)
  t.go('ann', { do: 'confirm', rev: t.rev() }, LONG)
  t.l = { ...t.l, bags: { ...t.l.bags, bo: addGoods(bagOf(t.l, 'bo'), goods(['flame-cinder'])) } }
  assert.equal(t.go('bo', { do: 'confirm', rev: t.rev() }, LONG), null)
  assert.equal(tradeOf(t.l, 't')!.end, 'clash')
  same(bagOf(t.l, 'ann'), bagAnn)
}

// ---- thousands of random presses: nothing is ever lost or made, and nothing moves without both
{
  const r = makeRng(54)
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]
  let done = 0
  for (let game = 0; game < 300; game++) {
    const t = table(OPEN)
    let now = 0
    for (let n = 0; n < 60 && isOpen(tradeOf(t.l, 't')!); n++) {
      now += r() * 4000
      const before = tradeOf(t.l, 't')!
      const who = pick(['ann', 'bo'])
      const rev = before.rev - (r() < 0.1 ? 1 : 0)
      t.go(who, pick<() => TradeAction>([
        () => ({ do: 'put', look: pick(CATALOG).id }), () => ({ do: 'put', look: pick([...bagAnn.looks, ...bagBo.looks]) }),
        () => ({ do: 'take', look: pick([...bagAnn.looks, ...bagBo.looks]) }),
        () => ({ do: 'resources', resources: { gold: Math.floor(r() * 120), essence: Math.floor(r() * 25) } }),
        () => ({ do: 'ready', rev }), () => ({ do: 'ready', rev }), () => ({ do: 'ready', rev }),
        () => ({ do: 'confirm', rev, risk: true }), () => ({ do: 'confirm', rev, risk: true }), () => ({ do: 'confirm', rev, risk: true }),
        () => (r() < 0.2 ? { do: 'cancel' } : r() < 0.4 ? { do: 'edit' } : { do: 'confirm', rev, risk: true }),
      ])(), now)
      const after = tradeOf(t.l, 't')!
      if (after.phase === 'done') {
        done++
        const them = before.sides[who === 'ann' ? 1 : 0]
        assert.ok(before.phase === 'review' && them.confirmed, 'done only when the other had confirmed already')
      } else if (after.phase === 'cancelled') {
        same(bagOf(t.l, 'ann'), bagAnn)
        same(bagOf(t.l, 'bo'), bagBo)
      }
    }
  }
  assert.ok(done > 20, `${done} of them went through`)
}

// ---- the desk: saves first, tells afterwards, and gives escrow back when it starts again
{
  let now = 0
  let saved = ''
  let fail = false
  const save = (l: Ledger): void => { if (fail) throw new Error('disk'); saved = JSON.stringify(l) }
  const desk = createTradeDesk({ save, now: () => now })
  assert.ok(desk.enter('ann', bagAnn) && desk.enter('bo', bagBo))
  assert.equal(desk.open('t', ANN, BO), null)
  assert.equal(desk.enter('ann', bagAnn), false)
  const ann = desk.link('t', 'ann')
  const bo = desk.link('t', 'bo')
  let heard = 0
  const stop = bo.onChange(() => heard++)
  assert.equal(ann.send({ do: 'put', look: 'flame-dawn' }), null)
  assert.equal(heard, 1)
  assert.equal(ann.send({ do: 'put', look: 'flame-dawn' }), 'not-owned')
  assert.equal(heard, 1, 'nothing to hear of')
  const v = bo.view()!
  assert.deepEqual(v.them.offer.looks, ['flame-dawn'])
  assert.deepEqual(v, JSON.parse(JSON.stringify(v)), 'a view can be sent')
  assert.equal(JSON.stringify(v).includes('flame-cinder'), false, 'and does not tell what else she owns')
  fail = true
  assert.throws(() => bo.send({ do: 'put', look: 'tide-moon' }))
  assert.deepEqual(bo.view()!.me.offer.looks, [], 'not saved, not done')
  fail = false
  const again = createTradeDesk({ ledger: JSON.parse(saved) as Ledger, save, now: () => now })
  same(bagOf(again.ledger, 'ann'), bagAnn)
  assert.equal(again.link('t', 'ann').view()!.end, 'restart')
  stop()
  now = TRADING.idleMs
  desk.tick()
  assert.equal(ann.view()!.end, 'timeout')
  assert.equal(heard, 1)
  assert.equal(desk.link('t', 'cy').view(), null)
}

// ---- the shop: bought looks stay, a given look comes off, a trade is booked once
{
  let s = normalizeShop({ owned: ['flame-cinder', 'flame-dawn', 'gale-lark'], worn: { fire: { outfit: 'flame-cinder' } } })
  s = redeem(s, 'pack_tide', 'r1')
  assert.deepEqual([...goodsFromShop(s).looks], ['flame-cinder', 'flame-dawn', 'gale-lark'])
  const after = tradeInShop(s, ['flame-cinder'], ['stone-moss'])
  assert.ok(after.owned.includes('stone-moss') && !after.owned.includes('flame-cinder'))
  assert.equal(after.worn.fire.outfit, undefined)
  assert.deepEqual(after.receipts, s.receipts)
  assert.equal(tradeInShop(after, ['flame-cinder'], ['stone-moss']), after)
  assert.equal(tradeInShop(s, ['tide-moon'], []), s, 'a bought look')
  assert.equal(tradeInShop(s, [], ['flame-dawn']), s, 'already there')
}

for (const [k, words] of Object.entries(PROBLEM_TEXT)) assert.match(words, /\.$/, k)
console.log('bases trading: ok')
