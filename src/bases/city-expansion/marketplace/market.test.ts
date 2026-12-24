// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/marketplace/market.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { recipeById, recipesFor, craftCost, GEAR_TIERS } from '../../blacksmith/crafting/index.ts'
import { newWallet, storageCaps } from '../../economy/wallet/index.ts'
import {
  BANNERS, BANNER_RATIO, ESSENCE_WORTH, MARKET, MATERIAL_IDS, MERCHANT_IDS, MOST_BOOST, RESTOCK_MS, bannerPixels, bannersOf, executeMarketTrade, forgeDiscount,
  hangBanner, inMark, mostOf, newMarket, normalizeMarket, offersOf, packItem, packOf, planId, quote, restock, restockIn, takeFromPack, wareById,
  waresOf, type MarketDesk, type MarketOrder, type MarketState, type TradeResult,
} from './rules.ts'

const T0 = 1000 * RESTOCK_MS + 5
const rich = newWallet({ gold: 100_000, essence: 5000, shards: 200 })
const desk = (market: MarketState, wallet = rich, now = T0): MarketDesk => ({ market, wallet, now })
function done(r: TradeResult): Extract<TradeResult, { ok: true }> {
  assert.equal(r.ok, true, JSON.stringify(r.ok ? '' : r.error))
  return r as Extract<TradeResult, { ok: true }>
}
const why = (r: TradeResult): string => (r.ok ? 'ok' : r.error.reason)

// ---- the wares ----
for (const f of FACTION_IDS) {
  const wares = waresOf(f)
  assert.equal(new Set(wares.map((w) => w.id)).size, wares.length)
  for (const w of wares) {
    assert.ok(w.worth >= 20 && (w.stock || w.buys), w.id)
    if ('pack' in w.gives) assert.ok(packItem(w.gives.pack), w.id)
  }
  // every plan is for a piece this faction can forge
  for (const w of wares.filter((x) => x.art === 'plan')) {
    const effect = packItem((w.gives as { pack: string }).pack)!.effect
    assert.ok(effect.kind === 'forge' && effect.recipe && recipeById(effect.recipe)?.faction === f)
  }
  for (const w of wares) {
    const effect = 'pack' in w.gives ? packItem(w.gives.pack)!.effect : null
    if (effect?.kind === 'siege-boost') assert.ok(effect.percent <= MOST_BOOST)
  }
}

// ---- stock and restocks ----
let varied = 0
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 40; seed++) {
    const m = newMarket(f, seed, T0)
    assert.deepEqual(m, newMarket(f, seed, T0))
    for (const id of MERCHANT_IDS) {
      const offers = offersOf(m, id)
      if (id === 'weaver') assert.equal(offers.length, 0)
      else assert.ok(offers.length >= 2, `${f} ${seed} ${id}`)
      for (const o of offers) if (o.buy !== null) assert.ok(o.stock >= o.ware.stock![0] && o.stock <= o.ware.stock![1])
    }
    if (JSON.stringify(offersOf(m, 'broker')) !== JSON.stringify(offersOf(newMarket(f, seed + 1, T0), 'broker'))) varied++
  }
}
assert.ok(varied > 150)

const m0 = newMarket('stone', 7, T0)
assert.equal(restock(m0, T0 + 100), m0)
assert.equal(restockIn(T0), Math.ceil((RESTOCK_MS - 5) / 1000))
assert.equal(restockIn(1001 * RESTOCK_MS), RESTOCK_MS / 1000)
assert.ok(restockIn(NaN) > 0)
const ration = done(executeMarketTrade(desk(m0), { item: 'qm-bandages', qty: 2 }))
assert.equal(ration.market.pack.bandages, 2)
assert.equal(offersOf(ration.market, 'quartermaster').find((o) => o.ware.id === 'qm-bandages')!.stock, offersOf(m0, 'quartermaster').find((o) => o.ware.id === 'qm-bandages')!.stock - 2)
const later = restock(ration.market, T0 + RESTOCK_MS)
assert.deepEqual(later.bought, {})
assert.equal(later.pack.bandages, 2)
assert.notEqual(JSON.stringify(offersOf(later, 'quartermaster')), JSON.stringify(offersOf(m0, 'quartermaster')))
// a clock set back: no new stock
const back = restock(ration.market, T0 - 3 * RESTOCK_MS)
assert.deepEqual(offersOf(back, 'quartermaster'), offersOf(ration.market, 'quartermaster'))

// ---- a trade is whole or nothing ----
assert.deepEqual(m0.pack, {})
const price = quote(m0, 'qm-bandages', 'buy', 2)!
assert.equal(ration.wallet.gold, rich.gold - price.gold)
assert.deepEqual(ration.receipt, {
  seq: 1, at: T0, merchant: 'quartermaster', side: 'buy', item: 'qm-bandages', name: 'Bandage Rolls', qty: 2,
  paid: { gold: price.gold, essence: 0, shards: 0 }, got: { gold: 0, essence: 0, shards: 0 },
})
const vial = done(executeMarketTrade(desk(m0), { item: 'al-vial' }))
assert.equal(vial.wallet.essence, rich.essence + 10)
assert.deepEqual(vial.market.pack, {})

const poor = newWallet({ gold: 5, essence: 0 })
const bad: [MarketOrder, string, MarketDesk?][] = [
  [{ item: 'nothing' }, 'unknown'],
  [{ item: '__proto__' }, 'unknown'],
  [{ item: 'qm-bandages', qty: 0 }, 'bad-quantity'],
  [{ item: 'qm-bandages', qty: -1 }, 'bad-quantity'],
  [{ item: 'qm-bandages', qty: 1.5 }, 'bad-quantity'],
  [{ item: 'qm-bandages', qty: NaN }, 'bad-quantity'],
  [{ item: 'qm-bandages', qty: 60 }, 'sold-out'],
  [{ item: 'qm-bandages', side: 'sell' }, 'not-traded'],
  [{ item: 'trader-ingot' }, 'not-traded'],
  [{ item: 'trader-timber', side: 'sell' }, 'not-in-pack'],
  [{ item: 'trader-essence', side: 'sell', qty: 11 }, 'not-wanted'],
  [{ item: 'qm-bandages', expect: 1 }, 'price-changed'],
  [{ item: 'qm-bandages' }, 'funds', desk(m0, poor)],
  [{ item: 'trader-essence', side: 'sell' }, 'funds', desk(m0, poor)],
  [{ item: 'stone-strata' }, 'funds', desk(m0, poor)],
  [{ item: 'tide-harbour' }, 'other-faction'],
  [{ item: 'stone-strata', qty: 2 }, 'bad-quantity'],
  [{ item: 'stone-strata', side: 'sell' }, 'not-traded'],
  [{ item: 'al-vial' }, 'no-room', { ...desk(m0), caps: { essence: rich.essence + 9 } }],
  [{ item: 'trader-essence', side: 'sell' }, 'no-room', { ...desk(m0), caps: { gold: rich.gold } }],
]
for (const [order, reason, at] of bad) {
  const d = at ?? desk(m0)
  const r = executeMarketTrade(d, order)
  assert.equal(why(r), reason, JSON.stringify(order))
  assert.equal(r.wallet, d.wallet)
  assert.equal(r.market, m0)
}
// exactly enough room is enough
done(executeMarketTrade({ ...desk(m0), caps: { essence: rich.essence + 10 } }, { item: 'al-vial' }))
// shown just before a restock, pressed just after it: the old price is not honoured quietly
const stale = executeMarketTrade(desk(m0, rich, T0 + RESTOCK_MS), { item: 'trader-timber', expect: 1 })
assert.equal(why(stale), 'price-changed')
assert.equal(stale.market.roll, m0.roll + 1)

// mostOf is what goes through, and one more does not
for (const [item, side] of [['al-flask', 'buy'], ['trader-essence', 'sell'], ['trader-timber', 'buy']] as const) {
  for (const w of [rich, newWallet({ gold: 200, essence: 34 })]) {
    const n = mostOf(desk(m0, w), item, side)
    if (n) done(executeMarketTrade(desk(m0, w), { item, side, qty: n }))
    assert.equal(executeMarketTrade(desk(m0, w), { item, side, qty: n + 1 }).ok, false)
  }
}

// ---- prices: nobody gets rich by carrying goods round the square ----
for (const f of FACTION_IDS) {
  for (let seed = 0; seed < 120; seed++) {
    const m = newMarket(f, seed, T0 + seed * RESTOCK_MS)
    const trader = offersOf(m, 'trader')
    const essenceSell = trader.find((o) => o.ware.id === 'trader-essence')!.sell! / 10
    for (const o of offersOf(m, 'alchemist')) assert.ok(o.buy! / (o.ware.gives as { essence: number }).essence > essenceSell * 1.2)
    for (const o of trader) if (o.buy !== null) assert.ok(o.buy > o.sell! * 1.3)
    for (const o of offersOf(m, 'broker')) {
      const same = trader.find((t) => JSON.stringify(t.ware.gives) === JSON.stringify(o.ware.gives))
      if (same) assert.ok(o.buy! > same.sell! * 1.15)
      // and what the Broker sells saves more at the forge than it costs
      const effect = packItem((o.ware.gives as { pack: string }).pack)!.effect
      assert.ok(effect.kind === 'forge' && effect.off.gold + effect.off.essence * ESSENCE_WORTH > o.buy!, o.ware.id)
    }
  }
}
// each load moves the price: against the buyer, and against the seller
assert.ok(quote(m0, 'trader-essence', 'buy', 4)!.gold > 4 * quote(m0, 'trader-essence', 'buy', 1)!.gold)
assert.ok(quote(m0, 'trader-essence', 'sell', 4)!.gold < 4 * quote(m0, 'trader-essence', 'sell', 1)!.gold)
const glut = done(executeMarketTrade(desk(m0), { item: 'trader-essence', side: 'sell', qty: 10 })).market
assert.equal(glut.demand['trader-essence'], -10)
assert.equal(restock(glut, T0 + RESTOCK_MS).demand['trader-essence'], -5)
assert.deepEqual(restock(glut, T0 + 9 * RESTOCK_MS).demand, {})
// one trade of four is the same as four trades of one
{
  let m = m0, w = rich
  for (let i = 0; i < 4; i++) ({ market: m, wallet: w } = done(executeMarketTrade(desk(m, w), { item: 'trader-essence', side: 'sell' })))
  const once = done(executeMarketTrade(desk(m0), { item: 'trader-essence', side: 'sell', qty: 4 }))
  assert.equal(w.gold, once.wallet.gold)
  assert.deepEqual(m.demand, once.market.demand)
}

/** Traders at random, and one that always buys what is cheap and sells what is dear, over 300 restocks. Whatever they
 *  hold in the end is counted at the best price the Trade Post could ever give. */
function trade(f: FactionId, seed: number, greedy: boolean): number {
  const rng = makeRng(seed)
  let m = newMarket(f, seed, T0)
  let w = newWallet({ gold: 4000, essence: 0 })
  const goods = waresOf(f).filter((x) => 'essence' in x.gives || (MATERIAL_IDS as readonly string[]).includes((x.gives as { pack: string }).pack))
  for (let i = 0; i < 1200; i++) {
    const now = T0 + Math.floor(i / 4) * RESTOCK_MS
    m = restock(m, now)
    const ware = goods[Math.floor(rng() * goods.length)]
    let side: 'buy' | 'sell' = rng() < 0.5 ? 'buy' : 'sell'
    if (greedy) {
      const q = quote(m, ware.id, 'buy', 1)!.gold / ware.worth
      side = q < 1.0 ? 'buy' : 'sell'
      if (q >= 1.0 && q < 1.1) continue
    }
    const r = executeMarketTrade(desk(m, w, now), { item: ware.id, side, qty: 1 + Math.floor(rng() * 4) })
    if (r.ok) ({ market: m, wallet: w } = r)
  }
  const top = MARKET.margin.buysAt * (1 + MARKET.drift)
  return w.gold + w.essence * ESSENCE_WORTH * top + packOf(m).reduce((n, p) => n + p.count * (wareById(f, `trader-${p.id}`)?.worth ?? 0) * top, 0)
}
for (let s = 1; s <= 30; s++) for (const greedy of [false, true]) {
  const end = trade(FACTION_IDS[s % 4], s, greedy)
  assert.ok(end <= 4000, `${s} ${greedy} ${end}`)
}

// ---- Shards: looks and nothing else ----
assert.ok(waresOf('flame').every((w) => !('shards' in w)))
const banner = done(executeMarketTrade(desk(m0), { item: 'stone-strata', expect: 9 }))
assert.equal(banner.wallet.shards, rich.shards - 9)
assert.equal(banner.wallet.gold, rich.gold)
assert.deepEqual(banner.market.banners, ['stone-strata'])
assert.equal(banner.market.hung, 'stone-strata')
assert.deepEqual(banner.market.pack, {})
assert.equal(why(executeMarketTrade(desk(banner.market), { item: 'stone-strata' })), 'already-yours')
assert.equal(hangBanner(banner.market, null).hung, null)
assert.equal(hangBanner(banner.market, 'stone-old-hill'), banner.market)
// every other trade leaves the Shards alone
for (const f of FACTION_IDS) for (const w of waresOf(f)) {
  const r = executeMarketTrade(desk(newMarket(f, 3, T0)), { item: w.id })
  if (r.ok) assert.equal(r.wallet.shards, rich.shards)
}
const looks = new Set(['id', 'faction', 'name', 'note', 'shards', 'cut', 'field', 'second', 'mark'])
assert.equal(new Set(BANNERS.map((b) => b.id)).size, BANNERS.length)
for (const b of BANNERS) assert.ok(Object.keys(b).every((k) => looks.has(k)) && b.shards > 0, b.id)
for (const f of FACTION_IDS) {
  assert.equal(bannersOf(f).length, 4)
  // each mark is there, and is not a blot
  let n = 0
  for (let y = -0.975; y < 1; y += 0.05) for (let x = -0.975; x < 1; x += 0.05) if (inMark(f, x, y)) n++
  assert.ok(n > 1600 * 0.12 && n < 1600 * 0.55, `${f} ${n}`)
}
const pic = bannerPixels(BANNERS[0], 40)
assert.equal(pic.data.length, 40 * Math.round(40 * BANNER_RATIO) * 4)

// ---- the pack at the forge ----
const recipe = recipesFor('stone')[0]
let stocked: MarketState = { ...m0, pack: { [planId(recipe.id)]: 2, ingot: 5, oil: 3, timber: 4 } }
for (const tier of GEAR_TIERS) {
  const cost = craftCost(recipe, tier)
  const d = forgeDiscount(stocked, recipe.id, cost)
  assert.ok(d.cost.gold >= cost.gold * 0.5 && d.cost.essence >= cost.essence * 0.5)
  assert.ok(d.cost.gold < cost.gold || d.cost.essence < cost.essence)
  assert.equal(d.used[planId(recipe.id)], 1)
  for (const [id, n] of Object.entries(d.used)) assert.ok(n <= stocked.pack[id])
}
assert.deepEqual(forgeDiscount(m0, recipe.id, { gold: 100, essence: 10 }), { cost: { gold: 100, essence: 10 }, used: {} })
assert.equal(forgeDiscount(stocked, recipesFor('stone')[1].id, { gold: 0, essence: 100 }).cost.essence, 100)
assert.equal(takeFromPack(stocked, 'ingot', 6), null)
assert.equal(takeFromPack(stocked, 'nothing'), null)
stocked = takeFromPack(stocked, 'ingot', 5)!
assert.ok(!('ingot' in stocked.pack))

// ---- the history, and stored values ----
let long = m0
let purse = newWallet({ gold: 9_000_000 })
for (let i = 0; i < 70; i++) {
  const now = T0 + i * RESTOCK_MS
  const r = done(executeMarketTrade(desk(long, purse, now), { item: 'al-vial' }))
  long = r.market
  purse = r.wallet
}
assert.equal(long.history.length, MARKET.history)
assert.equal(long.history.at(-1)!.seq, 70)
const end = T0 + 69 * RESTOCK_MS
assert.deepEqual(normalizeMarket(JSON.parse(JSON.stringify(long)), 'stone', 7, end), long)
assert.deepEqual(normalizeMarket(JSON.parse(JSON.stringify(banner.market)), 'stone', 7, T0), banner.market)
for (const junk of [null, 7, 'x', [], {}, { pack: { ingot: -4, nope: 3, oil: '2' }, banners: 'all', hung: 'stone-strata', history: [null, { item: 4 }], cycle: NaN }]) {
  assert.deepEqual(normalizeMarket(junk, 'gale', 5, T0), newMarket('gale', 5, T0))
}
// another faction's city: other shelves, the same pack and banners
const moved = normalizeMarket(banner.market, 'tide', 7, T0)
assert.deepEqual([moved.faction, moved.banners, moved.bought], ['tide', ['stone-strata'], {}])

// A first evening: what a level 1 base starts with buys something at every merchant who takes gold.
const first = newWallet({ gold: 250, essence: 50 })
for (const id of ['quartermaster', 'broker', 'alchemist', 'trader'] as const) {
  assert.ok(offersOf(m0, id).some((o) => executeMarketTrade({ ...desk(m0, first), caps: storageCaps(1) }, { item: o.ware.id }).ok), id)
}
console.log('market: ok')
