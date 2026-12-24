// The Marketplace: prices that cannot be farmed, trades that are whole or not made, materials in upgrades, the store room
// on the device, and the counters in every city. In node: `localStorage` is a stand-in.
import assert from 'node:assert/strict'
import { FACTION_IDS, makeRng } from '../../core/index.ts'
import { BUILDING_IDS, MAX_LEVEL, getUpgradeCost } from '../../economy/upgrades/index.ts'
import { PROFILE_KEY, loadProfile, normalizeProfile, type Profile } from '../../integration/stage2/profile.ts'
import { upgrade, vaultOf } from '../../integration/stage2/rules.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { marketPoints } from './marketPoints.ts'
import { MARKET_KEY, commit, loadStock, readMarket, saveStock, takeGoods } from './marketStore.ts'
import { BUILT_OF, ESSENCE_GOLD, GOODS, MATERIAL_SHARE, ROOM, goodOf, goodsFor, sellPrice, type GoodId } from './shopCatalog.ts'
import { buyGoods, buyUpgrade, mostToBuy, mostToSell, normalizeStock, quoteBuy, quoteSell, sellGoods, upgradeOffer, type Market } from './trade.ts'

const T0 = 1_800_000_000_000
const SAVE = { resources: { gold: 250, essence: 50 }, hero: { level: 1 } } as unknown as Parameters<typeof normalizeProfile>[1]
const profile = (gold: number, essence: number, levels: Partial<Profile['levels']> = {}): Profile => {
  const p = normalizeProfile(null, SAVE, T0)
  return { ...p, wallet: { ...p.wallet, gold, essence }, levels: { ...p.levels, ...levels } }
}
const market = (gold = 250, essence = 50, stock: Partial<Record<GoodId, number>> = {}, levels = {}): Market =>
  ({ profile: profile(gold, essence, levels), stock: normalizeStock(stock) })

// ---- the shelves ----
for (const f of FACTION_IDS) assert.equal(goodsFor(f, 'ammo').length, 2, `${f}: two kinds of ammunition`)
for (const g of GOODS) {
  const back = sellPrice(g)
  assert.ok(Number.isInteger(back.gold) && Number.isInteger(back.essence), `${g.id}: sells for whole coins`)
  assert.ok(back.gold < g.price.gold && back.essence <= g.price.essence, `${g.id}: never sells for its price`)
}
for (const id of BUILDING_IDS) {
  const prices = BUILT_OF[id].map((m) => goodOf(m)!.price.gold)
  assert.deepEqual(prices, [...prices].sort((a, b) => b - a), `${id}: dearest first`)
}

// ---- buying ----
{
  const m = market()
  const next = buyGoods(m, 'tide', 'frost-lance', 5)
  assert.equal(next.stock['frost-lance'], 5)
  assert.deepEqual([next.profile.wallet.gold, next.profile.wallet.essence], [190, 40])
  assert.equal(m.stock['frost-lance'], 0, 'the old market is as it was')
  assert.equal(next.profile.wallet.history.at(-1)?.reason, 'Market: 5 Frost Lance')
  const refused = (id: string, n: number, why: string, from = m): void => {
    assert.equal(quoteBuy(from, 'tide', id, n).refusal, why, `${n} ${id}`)
    assert.equal(buyGoods(from, 'tide', id, n), from, `${n} ${id}: nothing changes`)
  }
  refused('quake-mortar', 1, 'other-faction')
  refused('nothing', 1, 'unknown')
  for (const n of [0, -3, 1.5, NaN, Infinity]) refused('timber', n, 'unknown')
  refused('iron', 5, 'gold')
  refused('frost-lance', 1, 'essence', market(250, 1))
  refused('timber', 1, 'room', market(250, 50, { timber: ROOM.materials }))
  assert.equal(mostToBuy(m, 'frost-lance'), 20, 'gold is what runs out')
  assert.equal(mostToBuy(market(1e5, 9), 'frost-lance'), 4, 'essence is what runs out')
  assert.equal(mostToBuy(market(1e5, 1e5, { timber: 28 }), 'timber'), 2, 'room is what runs out')
}

// ---- selling ----
{
  const m = market(100, 50, { timber: 6, 'magma-mortar': 3 })
  assert.equal(sellGoods(m, 'timber', 4).profile.wallet.gold, 140)
  assert.equal(sellGoods(m, 'timber', 4).stock.timber, 2)
  assert.equal(sellGoods(m, 'timber', 7), m, 'not more than there is')
  assert.equal(sellGoods(m, 'magma-mortar', 3).stock['magma-mortar'], 0, 'also another faction\'s')
  const e = sellGoods(m, 'essence', 20)
  assert.deepEqual([e.profile.wallet.gold, e.profile.wallet.essence], [100 + 20 * ESSENCE_GOLD, 30])
  assert.equal(sellGoods(m, 'gold', 5), m)
  // a full vault: refused whole, never paid in part
  const cap = vaultOf(m.profile)
  const full = market(cap.gold - 25, 0, { timber: 6 })
  assert.equal(quoteSell(full, 'timber', 3).refusal, 'vault')
  assert.equal(sellGoods(full, 'timber', 3), full)
  assert.equal(mostToSell(full, 'timber'), 2)
  assert.equal(mostToSell(market(0, cap.essence, { 'frost-lance': 4 }), 'frost-lance'), 0, 'essence has to fit as well')
}

// ---- upgrades ----
{
  const cost = getUpgradeCost('outer-walls', 2)!
  const plain = market(500, 100)
  assert.deepEqual(buyUpgrade(plain, 'outer-walls', true).profile, upgrade(plain.profile, 'outer-walls'), 'without materials: the base\'s own upgrade')
  // 150 gold: at most 75 from materials, two stone (60) and no timber (20 would pass the half)
  const m = market(90, 100, { stone: 9, timber: 9 })
  const o = upgradeOffer(m, 'outer-walls', true)
  assert.deepEqual(o.materials, { stone: 2 })
  assert.equal(o.cost.gold, cost.gold - 60)
  assert.equal(upgradeOffer(m, 'outer-walls', false).block?.reason, 'resources', 'short of gold without them')
  assert.equal(buyUpgrade(m, 'outer-walls', false), m)
  const next = buyUpgrade(m, 'outer-walls', true)
  assert.deepEqual([next.profile.levels['outer-walls'], next.profile.wallet.gold, next.stock.stone, next.stock.timber], [2, 0, 7, 9])
  assert.equal(buyUpgrade(next, 'outer-walls', true), next, 'the vault has to follow first')
  assert.equal(upgradeOffer(next, 'outer-walls', true).block?.reason, 'prerequisite')
  const top = market(1e6, 1e6, {}, { 'citadel-vault': MAX_LEVEL })
  assert.equal(upgradeOffer(top, 'citadel-vault', true).next, null)
  assert.equal(buyUpgrade(top, 'citadel-vault', true), top)
  for (const id of BUILDING_IDS) for (let level = 1; level < MAX_LEVEL; level++) {
    const all = market(1e6, 1e6, { timber: 30, stone: 30, iron: 30 }, { [id]: level })
    const q = upgradeOffer(all, id, true)
    const gold = getUpgradeCost(id, level + 1)!.gold
    assert.ok(q.saved <= gold * MATERIAL_SHARE && q.cost.gold + q.saved === gold, `${id} ${level + 1}`)
  }
}

// ---- no way round in a circle: ten thousand random trades never make anybody richer ----
{
  const rnd = makeRng(67)
  // (worth: gold, essence at what it brings, goods at what they bring)
  const worth = (m: Market): number => m.profile.wallet.gold + m.profile.wallet.essence * ESSENCE_GOLD +
    GOODS.reduce((n, g) => n + m.stock[g.id] * (sellPrice(g).gold + sellPrice(g).essence * ESSENCE_GOLD), 0)
  let m = market(900, 180)
  let had = worth(m)
  let made = 0
  for (let i = 0; i < 10_000; i++) {
    if (i % 200 === 0) had = worth((m = market(900, 180)))
    const id = rnd() < 0.15 ? 'essence' : GOODS[Math.floor(rnd() * GOODS.length)].id
    const n = 1 + Math.floor(rnd() * 8)
    const next = rnd() < 0.5 ? buyGoods(m, goodOf(id)?.faction ?? 'stone', id, n) : sellGoods(m, id, n)
    if (next === m) continue
    made++
    assert.ok(worth(next) <= had && next.profile.wallet.gold >= 0 && next.profile.wallet.essence >= 0, `trade ${i}`)
    had = worth(next)
    m = next
  }
  assert.ok(made > 1000, `${made} trades`)
}

// ---- on the device ----
{
  const store = new Map<string, string>()
  let refuse = ''
  Object.assign(globalThis, { localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { if (k === refuse) throw new Error('full'); store.set(k, v) },
  } })
  assert.deepEqual(loadStock(), normalizeStock(null), 'nothing stored yet')
  for (const junk of ['{', '5', '{"stock":7}', '{"stock":{"timber":-4,"iron":"x","stone":1e9,"gold":5}}']) {
    store.set(MARKET_KEY, junk)
    const s = loadStock()
    assert.ok(s.timber === 0 && s.iron === 0 && s.stone <= ROOM.materials && !('gold' in s), junk)
  }
  store.clear()
  const was = readMarket(T0)
  assert.equal(was.profile.wallet.gold, 250, 'the starter purse')
  const next = buyGoods(was, 'stone', 'timber', 3)
  assert.ok(commit(was, next))
  assert.equal(readMarket(T0).stock.timber, 3)
  assert.equal(loadProfile(T0).wallet.gold, 190, 'the base sees the same purse')
  // storage that takes only one of the two: neither the gold nor the goods move
  for (const key of [MARKET_KEY, PROFILE_KEY]) {
    refuse = key
    const m = readMarket(T0)
    assert.equal(commit(m, buyGoods(m, 'stone', 'timber', 2)), false, key)
    assert.deepEqual([readMarket(T0).stock.timber, readMarket(T0).profile.wallet.gold], [3, 190], key)
    refuse = ''
  }
  // the cannons
  saveStock({ ...loadStock(), 'quake-mortar': 5 })
  assert.deepEqual([takeGoods('quake-mortar', 3), takeGoods('quake-mortar', 3), takeGoods('quake-mortar', 1), takeGoods('quake-mortar', -1), takeGoods('x', 1)], [3, 2, 0, 0, 0])
  assert.equal(loadStock().timber, 3)
}

// ---- the counters ----
for (const f of FACTION_IDS) for (let seed = 1; seed <= 6; seed++) {
  const layout = starterBaseLayout(f, seed)
  const at = marketPoints(layout)
  assert.equal(at.length, 3, `${f} ${seed}: three counters`)
  for (const p of at) assert.ok(isWalkable(layout, p.x, p.z), `${f} ${seed}: the counter at ${p.z} can be stood at`)
}

console.log('marketplace-shop: all good')
