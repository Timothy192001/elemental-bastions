import assert from 'node:assert/strict'
import { isRole } from '../../../game/motion-roles.ts'
import { CATALOG, itemOf } from '../../../shop/catalog.ts'
import { SHOP_KEY, normalizeShop } from '../../../shop/economy.ts'
import { getShop, usePurse } from '../../../shop/store.ts'
import { FACTION_IDS } from '../../core/index.ts'
import {
  KIND_NAMES,
  LOOKS,
  SHARD_REWARDS,
  SLOT_OF,
  buyLook,
  claimReward,
  equipLook,
  heroLook,
  isEquipped,
  isUnlocked,
  lookOf,
  lookStatus,
  looksOf,
  newCosmetics,
  normalizeCosmetics,
  shopPurse,
  toShopItem,
  unequipSlot,
  type CosmeticLook,
  type LookKind,
  type ShardPurse,
  type ShardReward,
} from './index.ts'

// ---- no pay-to-win: the types (each line must fail to compile, or `npx tsc --noEmit` fails)
const plain = { id: 'x', faction: 'stone', name: 'X', note: '', swatch: 0, kind: 'trail', trail: 'dust', shards: 1 } as const
const strong = { ...plain, power: 5 }
const quick = { ...plain, moveSpeed: 1.01 }
const kitted = { ...plain, stats: { defense: 1 } }
const free = { ...plain, reward: 'hero-level-10' } as const
const fine: CosmeticLook = plain
// @ts-expect-error a look with a stat
const bad1: CosmeticLook = strong
// @ts-expect-error a look with a fight multiplier
const bad2: CosmeticLook = quick
// @ts-expect-error a look with a block of stats
const bad3: CosmeticLook = kitted
// @ts-expect-error a price and a milestone at once
const bad4: CosmeticLook = free
// @ts-expect-error a milestone that also pays Base Gold
const bad5: ShardReward = { id: 'hero-level-10', name: '', shards: 1, gold: 100 }
assert.equal([fine, bad1, bad2, bad3, bad4, bad5].length, 6)

// ---- no pay-to-win: the data (only fields that are looks, all the way down)
const FIELDS: Record<LookKind, string[]> = { skin: ['dye'], robe: ['dye', 'hood'], trail: ['trail'], victory: ['stance'] }
for (const l of LOOKS) {
  const allowed = ['id', 'faction', 'kind', 'name', 'note', 'swatch', l.reward ? 'reward' : 'shards', ...FIELDS[l.kind]]
  assert.deepEqual(Object.keys(l).sort(), allowed.sort(), `${l.id} has its look and nothing else`)
  if (l.kind === 'skin' || l.kind === 'robe') {
    for (const [part, hex] of Object.entries(l.dye)) {
      assert.ok(['coat', 'under', 'wrap', 'metal', 'plate'].includes(part), `${l.id}: ${part} is a part of the clothes`)
      assert.ok(Number.isInteger(hex) && hex >= 0 && hex <= 0xffffff, `${l.id}: ${part} is a colour`)
    }
  }
  if (l.kind === 'victory') assert.ok(isRole(l.stance), `${l.id} plays a clip that exists`)
  if (!l.reward) assert.ok(Number.isInteger(l.shards) && l.shards! > 0, `${l.id} has a price`)
}
for (const r of SHARD_REWARDS) assert.deepEqual(Object.keys(r).sort(), ['id', 'name', 'shards'], `${r.id} pays Shards only`)

// ---- the catalog: the same for every faction, no name twice, none of the shop's
for (const key of ['id', 'name'] as const) {
  const all = [...LOOKS, ...CATALOG].map((l) => l[key])
  assert.equal(new Set(all).size, all.length, `every ${key} once`)
}
const cost = (f: (typeof FACTION_IDS)[number]) => looksOf(f).map((l) => `${l.kind} ${l.shards ?? l.reward}`)
for (const f of FACTION_IDS) {
  for (const k of Object.keys(KIND_NAMES) as LookKind[]) assert.ok(looksOf(f, k).length > 0, `${f} has ${KIND_NAMES[k]}`)
  assert.deepEqual(cost(f), cost('stone'), `${f} pays what the others pay`)
}

// ---- buying
const purseOf = (n: number, works = true): ShardPurse => ({
  shards: () => n,
  change: (by) => works && n + by >= 0 && ((n += by), true),
})
const s0 = newCosmetics()
assert.deepEqual(s0.owned, [])
const robe = 'eb-stone-hollow'
const skin = 'eb-stone-quarry'
const price = lookOf(robe)!.shards!
const p = purseOf(price + 1)
assert.equal(lookStatus(s0, lookOf(robe)!, price - 1), 'short')
assert.equal(lookStatus(s0, lookOf(robe)!, price), 'affordable')
const bought = buyLook(s0, robe, p)
assert.ok(bought.ok)
assert.equal(p.shards(), 1)
const s1 = bought.state
assert.ok(isUnlocked(s1, robe) && !isEquipped(s1, robe))
assert.ok(!isUnlocked(s0, robe), 'the old state is as it was')
assert.equal(lookStatus(s1, lookOf(robe)!, 0), 'owned')
assert.deepEqual(buyLook(s1, robe, purseOf(99)), { ok: false, state: s1, error: 'already' })
assert.deepEqual(buyLook(s1, skin, p), { ok: false, state: s1, error: 'short', missing: lookOf(skin)!.shards! - 1 })
assert.deepEqual(buyLook(s1, 'power-sword', purseOf(99)), { ok: false, state: s1, error: 'unknown' })
assert.deepEqual(buyLook(s1, 'eb-stone-elder', purseOf(99)), { ok: false, state: s1, error: 'reward-only' })
assert.deepEqual(buyLook(s1, skin, purseOf(99, false)), { ok: false, state: s1, error: 'purse' })
assert.equal(p.shards(), 1, 'a refusal costs nothing')

// ---- wearing: a skin and a robe share the clothes' slot; one faction's look never lands on another
assert.equal(equipLook(s1, skin), s1, 'not owned')
const both = buyLook(equipLook(s1, robe), skin, purseOf(99)).state
assert.ok(isEquipped(both, robe))
const changed = equipLook(both, skin)
assert.ok(isEquipped(changed, skin) && !isEquipped(changed, robe) && isUnlocked(changed, robe))
assert.equal(equipLook(changed, skin), changed)
assert.deepEqual(changed.worn.flame, {})
const bare = unequipSlot(changed, 'stone', 'outfit')
assert.deepEqual(bare.worn.stone, {})
assert.equal(unequipSlot(bare, 'stone', 'outfit'), bare)

// ---- milestones pay once, and give their looks to every faction
const q = purseOf(0)
const claimed = claimReward(s0, 'hero-level-25', q)
assert.ok(claimed.ok)
assert.equal(q.shards(), SHARD_REWARDS.find((r) => r.id === 'hero-level-25')!.shards)
for (const f of FACTION_IDS) assert.ok(isUnlocked(claimed.state, `eb-${f}-elder`), `${f}'s elder robe`)
assert.deepEqual(claimReward(claimed.state, 'hero-level-25', q), { ok: false, state: claimed.state, error: 'already' })
assert.deepEqual(claimReward(s0, 'hero-level-25', purseOf(0, false)), { ok: false, state: s0, error: 'purse' })
assert.equal(claimReward(s0, 'nonsense' as never, q).ok, false)

// ---- what was stored comes back, and what makes no sense does not
const full = equipLook(equipLook(claimed.state, 'eb-tide-elder'), 'eb-gale-elder')
assert.deepEqual(normalizeCosmetics(JSON.parse(JSON.stringify(full))), full)
assert.deepEqual(normalizeCosmetics({ ...changed, power: 9, stats: {} }), changed, 'unknown fields go')
for (const junk of [null, 7, 'x', [], { owned: 'all', worn: 3, claimed: {} }]) assert.deepEqual(normalizeCosmetics(junk), s0)
const forged = normalizeCosmetics({
  owned: [robe, robe, 'power-sword', 'eb-flame-elder', 'eb-stone-trail'],
  worn: { stone: { outfit: 'eb-stone-trail', trail: 'eb-tide-trail', victory: 'eb-stone-victory' }, flame: { outfit: robe }, void: {} },
})
assert.deepEqual(forged.owned, [robe, 'eb-stone-trail'], 'once each, and no elder robe without its milestone')
assert.deepEqual(forged.worn, s0.worn, 'wrong slot, wrong faction, not owned')

// ---- the shop's side: its words, and both worn together
for (const l of LOOKS) {
  const item = toShopItem(l)
  assert.equal(item === null, l.reward !== undefined, l.id)
  if (!item) continue
  assert.equal(item.money, 'shards')
  assert.equal(item.price, l.shards)
  assert.equal(item.slot, SLOT_OF[l.kind] === 'victory' ? 'stance' : SLOT_OF[l.kind])
  assert.ok(item.dye || item.trail || item.stance, `${l.id} has its look there too`)
}
const shopWears = normalizeShop({
  owned: ['stone-moss', 'stone-plate', 'stone-steps', 'stone-stance'],
  worn: { earth: { outfit: 'stone-moss', armor: 'stone-plate', trail: 'stone-steps', stance: 'stone-stance' } },
})
const plate = itemOf('stone-plate')!.dye!
assert.deepEqual(heroLook(s0, 'stone', shopWears), { dyes: [itemOf('stone-moss')!.dye, plate], hood: null, trail: 'gravel', stance: 'earth.wall' })
const mine = heroLook(equipLook(both, robe), 'stone', shopWears)
assert.deepEqual(mine, { dyes: [toShopItem(lookOf(robe)!)!.dye, plate], hood: 'up', trail: 'gravel', stance: 'earth.wall' })
assert.deepEqual(heroLook(s0, 'tide', shopWears), { dyes: [], hood: null, trail: null, stance: null })

// ---- the shop's Shards as the purse, with its real store
assert.equal(shopPurse.change(5), false, 'no storage: nothing is promised')
const kept = new Map<string, string>()
let locked = false
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (locked) throw new Error('full')
    kept.set(k, v)
  },
}
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
assert.ok(shopPurse.change(3), 'before the shop has stored anything')
assert.equal(getShop().shards, 3)
// Coins are another module's: they must be neither lost nor written into the shop's own store.
let coins = 70
usePurse({ coins: () => coins, setCoins: (n) => void (coins = n) })
kept.set(SHOP_KEY, JSON.stringify({ ...JSON.parse(kept.get(SHOP_KEY)!), owned: ['tide-moon'], shards: price }))
const paid = buyLook(s0, robe, shopPurse)
assert.ok(paid.ok)
assert.equal(getShop().shards, 0)
assert.equal(coins, 70)
assert.deepEqual(getShop().owned, ['tide-moon'])
assert.equal(JSON.parse(kept.get(SHOP_KEY)!).coins, 0)
assert.ok(claimReward(s0, 'first-duel-win', shopPurse).ok)
assert.equal(getShop().shards, 5)
for (const by of [-6, 0.5, NaN, Infinity]) assert.equal(shopPurse.change(by), false, `${by}`)
locked = true
assert.equal(shopPurse.change(-1), false, 'storage full')
assert.equal(claimReward(s0, 'first-siege-win', shopPurse).ok, false)
assert.equal(getShop().shards, 5)

console.log('bases cosmetics: ok')
