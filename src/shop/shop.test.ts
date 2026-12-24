// The shop: what is earned, bought, worn and kept, and the doors for videos and purchases. `npm run test:menu`.
import assert from 'node:assert/strict'
import { isRole } from '../game/motion-roles.ts'
import { NO_ADS, NO_STORE, bridgeAds, crazyAds, getAds, getStore, mockAds, mockStore, pokiAds, setAds, setStore, type Purchase } from './adapters.ts'
import { CATALOG, FAMILY, PRODUCTS, SLOTS } from './catalog.ts'
import { PAY, SHOP_KEY, VIDEO, buyItem, dayOf, missing, normalizeShop, payMatch, payVideo, redeem, takeOff, wearItem, type ShopState } from './economy.ts'
import * as shop from './store.ts'

const DAY = '2026-12-23'
const fresh = normalizeShop(null)
const rich: ShopState = { ...fresh, coins: 5000, shards: 500 }

// ---- the catalog: every element has every kind, everything can be earned, nothing makes anybody stronger
assert.deepEqual(Object.values(FAMILY).sort(), ['Flame', 'Gale', 'Stone', 'Tide'])
assert.equal(new Set(CATALOG.map((i) => i.id)).size, CATALOG.length)
assert.equal(new Set(CATALOG.map((i) => i.name)).size, CATALOG.length)
const LOOKS = ['id', 'el', 'name', 'note', 'slot', 'price', 'money', 'swatch', 'dye', 'trail', 'stance']
for (const i of CATALOG) {
  assert(i.price > 0, `${i.id} has a price in play`)
  for (const k of Object.keys(i)) assert(LOOKS.includes(k), `${i.id}: "${k}" is not a look`)
  assert(i.slot === 'outfit' || i.slot === 'armor' ? i.dye : i.slot === 'trail' ? i.trail : i.stance && isRole(i.stance), `${i.id} has its look`)
}
for (const el of ['fire', 'water', 'earth', 'air'] as const) for (const s of SLOTS) assert(CATALOG.some((i) => i.el === el && i.slot === s.id), `${el} ${s.id}`)
for (const p of PRODUCTS) for (const id of p.items) assert(CATALOG.some((i) => i.id === id), `${p.id}: ${id} can be earned too`)

// ---- what a match pays
const lost = payMatch(fresh, { won: false, seconds: 90 }, DAY)
assert.deepEqual(lost.grant, { shards: 0, firstWin: false })
const won = payMatch(lost.state, { won: true, seconds: 90 }, DAY)
assert.deepEqual(won.grant, { shards: PAY.winShards + PAY.firstWin, firstWin: true })
const again = payMatch(won.state, { won: true, seconds: 90 }, DAY)
assert.deepEqual(again.grant, { shards: PAY.winShards, firstWin: false })
assert.equal(again.state.shards, won.grant.shards + again.grant.shards)
assert.equal(again.state.coins, 0) // (a match's Coins are src/progression's to pay)
assert.equal(payMatch(again.state, { won: true, seconds: 90 }, '2026-12-24').grant.firstWin, true)
assert.equal(payMatch(fresh, { won: true, seconds: 5 }, DAY).grant.shards, 0)
assert.equal(payMatch(fresh, { won: true, seconds: 90, practice: true }, DAY).grant.shards, 0)
let day = fresh
for (let n = 0; n < PAY.perDay + 5; n++) day = payMatch(day, { won: true, seconds: 60 }, DAY).state
assert.equal(day.shards, PAY.perDay * PAY.winShards + PAY.firstWin)
assert.equal(dayOf(new Date(2026, 0, 5, 23, 59)), '2026-01-05')

// ---- buying and wearing
const [a, b] = CATALOG.filter((i) => i.el === 'fire' && i.slot === 'outfit')
assert.equal(buyItem(fresh, a.id), fresh)
assert.equal(missing({ ...fresh, coins: a.price - 1 }, a), 1)
const one = buyItem({ ...fresh, coins: a.price }, a.id)
assert.equal(one.coins, 0)
assert.deepEqual(one.owned, [a.id])
assert.equal(one.worn.fire.outfit, a.id)
assert.equal(buyItem({ ...one, coins: 999 }, a.id).coins, 999)
const two = buyItem({ ...one, coins: b.price }, b.id)
assert.equal(two.worn.fire.outfit, b.id)
assert.equal(wearItem(two, a.id).worn.fire.outfit, a.id)
assert.equal(wearItem(fresh, a.id), fresh)
assert.equal(takeOff(two, 'fire', 'outfit').worn.fire.outfit, undefined)
assert.deepEqual(two.worn.water, {})
const plate = CATALOG.find((i) => i.money === 'shards')!
const cut = buyItem(rich, plate.id)
assert.equal(cut.shards, rich.shards - plate.price)
assert.equal(cut.coins, rich.coins)

// ---- what was stored is made safe
const bad = normalizeShop({ coins: -5, shards: 'x', owned: [a.id, 'free-sword'], worn: { fire: { outfit: b.id, armor: a.id }, water: { outfit: a.id } }, receipts: [1, 'r'] })
assert.deepEqual([bad.coins, bad.shards, bad.owned, bad.worn.fire, bad.worn.water, bad.receipts], [0, 0, [a.id], { outfit: a.id }, {}, ['r']])

// ---- kept on the device
const box = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) } })
const put = (s: ShopState): void => {
  box.set(SHOP_KEY, JSON.stringify(s))
  shop.readShop()
}
const kept = (): ShopState => normalizeShop(JSON.parse(box.get(SHOP_KEY)!))
put(rich)
let told = 0
const off = shop.onShop(() => told++)
assert.equal(shop.buy(a.id), true)
assert.equal(shop.buy(a.id), false)
assert.equal(told, 1)
off()
assert.deepEqual([kept().owned, kept().worn.fire.outfit, kept().coins], [[a.id], a.id, rich.coins - a.price])
assert.equal(shop.unwear('fire', 'outfit'), true)
assert.equal(kept().worn.fire.outfit, undefined)
assert.equal(shop.wear(a.id), true)
assert.equal(kept().worn.fire.outfit, a.id)
const before = kept()
assert.equal(shop.matchOver({ won: true, seconds: 60 }, DAY).shards, PAY.winShards + PAY.firstWin)
assert.deepEqual([kept().coins, kept().shards], [before.coins, before.shards + PAY.winShards + PAY.firstWin])

// ---- videos: shut by default; only one watched to its end pays; so many a day
put({ ...fresh, day: DAY })
assert.equal(getAds(), NO_ADS)
assert.equal(shop.videosNow(DAY), 0)
assert.equal(await shop.watchVideo(DAY), 'failed')
assert.equal(shop.getShop().coins, 0)
for (const r of ['skipped', 'failed'] as const) {
  setAds(mockAds(r))
  assert.equal(await shop.watchVideo(DAY), r)
}
setAds(bridgeAds('broken', () => Promise.reject(new Error('no fill'))))
assert.equal(await shop.watchVideo(DAY), 'failed')
assert.equal(shop.getShop().coins, 0)
setAds(mockAds())
const both = await Promise.all([shop.watchVideo(DAY), shop.watchVideo(DAY)]) // (a double tap)
assert.deepEqual(both, ['watched', 'failed'])
for (let n = 0; n < 5; n++) await shop.watchVideo(DAY)
assert.equal(shop.getShop().coins, VIDEO.coins * VIDEO.perDay)
assert.equal(shop.videosNow(DAY), 0)
assert.equal(shop.videosNow('2026-12-24'), VIDEO.perDay)
assert.equal(payVideo(shop.getShop(), DAY), shop.getShop())
setAds(null)
assert.equal(getAds(), NO_ADS)
assert.equal(await pokiAds({ rewardedBreak: async () => true }).rewarded(), 'watched')
assert.equal(await pokiAds({ rewardedBreak: async () => false }).rewarded(), 'skipped')
assert.equal(await crazyAds({ ad: { requestAd: (_, c) => c.adFinished() } }).rewarded(), 'watched')
assert.equal(await crazyAds({ ad: { requestAd: (_, c) => c.adError('unfilled') } }).rewarded(), 'failed')
assert.equal(await crazyAds({ ad: { requestAd: () => { throw new Error('off') } } }).rewarded(), 'failed')

// ---- purchases: shut by default; a receipt counts once; looks only
assert.equal(getStore(), NO_STORE)
assert.deepEqual(await getStore().products(), [])
assert.equal(await shop.purchase('pack_flame'), false)
const bought: Purchase[] = []
setStore(mockStore(PRODUCTS.map((p) => p.id), bought))
const money = [shop.getShop().coins, shop.getShop().shards]
assert.equal(await shop.purchase('pack_flame'), true)
assert(CATALOG.filter((i) => i.el === 'fire').every((i) => shop.getShop().owned.includes(i.id)))
assert(!shop.getShop().owned.some((id) => CATALOG.find((i) => i.id === id)!.el !== 'fire'))
assert.deepEqual([shop.getShop().coins, shop.getShop().shards], money)
assert.equal(await shop.restorePurchases(), 0)
put(fresh) // (a new phone)
assert.equal(await shop.restorePurchases(), 1)
assert.equal(shop.getShop().owned.length, 6)
assert.equal(await shop.purchase('pack_unknown'), false)
const once = redeem(fresh, 'mastery_pass', 'r1')
assert.equal(once.pass, true)
assert.equal(redeem(once, 'mastery_pass', 'r1'), once)
assert.equal(redeem(fresh, 'mastery_pass', ''), fresh)
assert.equal(payMatch(once, { won: true, seconds: 60 }, DAY).grant.shards, PAY.winShards + PAY.firstWin + PAY.passShards)
setStore(null)

// ---- somebody else's purse (src/progression's Mastery Coins): one wallet, nothing counted twice
put({ ...fresh, coins: 100 })
let theirs = 60
const purse = { coins: () => theirs, setCoins: (n: number) => void (theirs = n) }
shop.usePurse(purse)
assert.equal(theirs, 160)
assert.equal(kept().coins, 0)
assert.equal(shop.buy(a.id), true)
assert.equal(theirs, 160 - a.price)
theirs += 200 // (a bounty was paid)
assert.equal(shop.readShop().coins, 360 - a.price)
theirs += 40
assert.equal(shop.getShop().coins, 400 - a.price) // (what the menu shows is never the old amount)
shop.matchOver({ won: true, seconds: 60 }, DAY)
assert.equal(theirs, 400 - a.price)
shop.usePurse(purse)
assert.equal(theirs, 400 - a.price)

console.log('shop: ok')
