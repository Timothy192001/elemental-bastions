import assert from 'node:assert/strict'
import {
  BOUNTY_POOLS, COINS, RANKS, REWARDS, STYLE, StyleWatch, XP, applyMatch, bountiesFor, bountyViews, buyReward, dayKey, nextReward, noStyle,
  normalizeProgression, rankOf, rollDay, streakBonus, styleXp, toggleReward, type MatchSample, type Progression,
} from './rules.ts'

const day = (n: number): string => new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10)
const fresh = (d = day(0)): Progression => rollDay(normalizeProgression(null), d)

// what is stored comes back the same, and rubbish is made safe
{
  const p = fresh()
  assert.deepEqual(normalizeProgression(JSON.parse(JSON.stringify(p))), p)
  for (const bad of [null, 7, 'x', [], { xp: 3, coins: -4, owned: 'all', bounties: [null, { id: 'no' }], day: '../..' }]) {
    const q = normalizeProgression(bad)
    assert.equal(q.coins, 0)
    assert.deepEqual(q.bounties, [])
    assert.deepEqual(q.owned, [])
    assert.equal(q.day, '')
  }
  // nothing is worn that is not owned
  assert.deepEqual(normalizeProgression({ owned: ['frost-trail'], worn: ['frost-trail', 'ember-aura'] }).worn, ['frost-trail'])
}

// ranks
assert.deepEqual(RANKS.map((r) => rankOf(r.from).name), ['Initiate', 'Adept', 'Master', 'Grandmaster'])
assert.equal(rankOf(RANKS[1].from - 1).name, 'Initiate')
assert.equal(rankOf(RANKS[1].from).share, 0)
assert.equal(rankOf(1e9).share, 1)

// the bounties: the same all day, three different things, others tomorrow; at the player's own midnight
{
  const seen = new Set<string>()
  for (let i = 0; i < 400; i++) {
    const b = bountiesFor(day(i))
    assert.equal(b.length, 3)
    assert.equal(new Set(b.map((x) => x.metric)).size, 3)
    assert.deepEqual(bountiesFor(day(i)), b)
    const next = bountiesFor(day(i + 1))
    assert.notEqual(next[0].id, b[0].id)
    assert.notEqual(next[2].id, b[2].id)
    for (const x of b) seen.add(x.id)
  }
  assert.equal(seen.size, BOUNTY_POOLS.flat().length, 'every bounty comes up')
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
  const p = { ...fresh(), bounties: fresh().bounties.map((b) => ({ ...b, n: 1 })) }
  assert.equal(rollDay(p, day(0)), p)
  assert.ok(rollDay(p, day(1)).bounties.every((b) => b.n === 0 && !b.paid))
}

// a match: XP to the element played alone, style capped, the streak's share, coins once
{
  const style = { combos: 6, flips: 2, guards: 4, signatures: 3 }
  const a = applyMatch(fresh(), 'water', { style, kills: 2, won: true })
  assert.equal(a.reward.xp, XP.finish + XP.win + styleXp(style))
  assert.deepEqual([a.state.xp.water, a.state.xp.fire, a.state.streak, a.state.wins], [a.reward.xp, 0, 1, 1])
  assert.ok(a.reward.coins >= COINS.welcome)
  const b = applyMatch(a.state, 'water', { style, kills: 0, won: true })
  assert.equal(b.reward.streakXp, Math.round((XP.finish + XP.win + styleXp(style)) * XP.streak))
  const c = applyMatch(b.state, 'fire', { style: noStyle(), kills: 0, won: false })
  assert.deepEqual([c.state.streak, c.state.bestStreak, c.reward.xp], [0, 2, XP.finish])
  assert.equal(streakBonus(50), XP.streakCap)
  assert.equal(styleXp({ combos: 999, flips: 0, guards: 0, signatures: 0 }), STYLE.combos.most * STYLE.combos.xp)
  // a bounty is paid once
  let p = fresh()
  let paid = 0
  for (let i = 0; i < 12; i++) {
    const r = applyMatch(p, 'earth', { style: { combos: 20, flips: 20, guards: 20, signatures: 20 }, kills: 20, won: true })
    p = r.state
    paid += r.reward.bounties.length
  }
  assert.equal(paid, 3)
  assert.ok(bountyViews(p).every((v) => v.done && v.n === v.goal))
}

// the first match, even lost without a blow, pays for the first reward
{
  const { state } = applyMatch(fresh(), 'air', { style: noStyle(), kills: 0, won: false })
  assert.equal(nextReward(state)!.id, 'golden-trim')
  const got = buyReward(state, 'golden-trim')
  assert.deepEqual([got.owned, got.worn, got.coins], [['golden-trim'], ['golden-trim'], state.coins - REWARDS[0].price])
  assert.equal(buyReward(got, 'golden-trim'), got)
  assert.equal(buyReward(got, 'ember-aura'), got)
  assert.deepEqual(toggleReward(got, 'golden-trim').worn, [])
  assert.equal(toggleReward(got, 'ember-aura'), got)
}

// a Grandmaster has the crest by right
{
  const p = { ...fresh(), xp: { earth: RANKS[3].from - 1, fire: 0, water: 0, air: 0 } }
  const r = applyMatch(p, 'earth', { style: noStyle(), kills: 0, won: false })
  assert.ok(r.reward.rankUp && r.state.owned.includes('grandmaster-crest'))
}

// reading the style from the game's counts
{
  const s: MatchSample = { hits: 0, rowOn: false, guards: 2, flips: 7, kills: 0 }
  const w = new StyleWatch(s)
  const go = (o: Partial<MatchSample>) => w.step(Object.assign(s, o))
  assert.deepEqual(go({}), [])
  go({ hits: 2, rowOn: true })
  assert.deepEqual(go({ hits: 3 }), ['combos'])
  assert.deepEqual(go({ hits: 9 }), [], 'one row, one combo')
  go({ rowOn: false })
  assert.deepEqual(go({ hits: 4, rowOn: true }), ['combos'])
  go({ hits: 1 })
  assert.deepEqual(go({ hits: 3 }), ['combos'], 'a new row in the very next frame')
  assert.deepEqual(go({ guards: 4, flips: 8 }), ['guards', 'flips'])
  go({ guards: 1 }) // back on the field as a new fighter
  go({ kills: 3 })
  w.signature()
  assert.deepEqual(w.tally, { style: { combos: 3, flips: 1, guards: 3, signatures: 1 }, kills: 3 })
}

// one wallet with the shop: its Coins move over once, both spend the same ones, and a match pays Coins once
{
  const box = new Map<string, string>()
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) } })
  const kept = (k: string): { coins: number; shards: number } => JSON.parse(box.get(k)!)
  box.set('eb_shop_v1', JSON.stringify({ coins: 100, shards: 3 }))
  box.set('eb_progression_v1', JSON.stringify({ ...fresh(), coins: 80 }))
  const shop = await import('../shop/store.ts')
  const mine = await import('./store.ts')
  const { joinPurse } = await import('./purse.ts')
  joinPurse()
  assert.deepEqual([mine.getProgression().coins, shop.getShop().coins, shop.getShop().shards], [180, 180, 3])
  assert.deepEqual([kept('eb_progression_v1').coins, kept('eb_shop_v1').coins], [180, 0])
  joinPurse() // (the next visit)
  assert.equal(kept('eb_progression_v1').coins, 180)
  let told = 0
  shop.onShop(() => told++)
  assert.equal(shop.buy('flame-cinder'), true)
  assert.equal(mine.getProgression().coins, 60)
  told = 0
  mine.saveProgression(buyReward(mine.getProgression(), 'golden-trim'))
  assert.ok(told > 0) // (the menu's wallet is painted again)
  assert.equal(shop.getShop().coins, 0)
  // a first match, won: the shop adds Shards, the Coins are the ones on the mastery panel and no more
  shop.matchOver({ won: true, seconds: 60 }, day(0))
  const { state, reward } = applyMatch(mine.readProgression(), 'fire', { style: noStyle(), kills: 0, won: true })
  mine.saveProgression(state)
  assert.ok(reward.coins >= COINS.welcome)
  assert.equal(shop.getShop().coins, reward.coins)
  assert.ok(shop.getShop().shards > 3)
  assert.deepEqual([...shop.getShop().owned, ...mine.getProgression().owned], ['flame-cinder', 'golden-trim'])
}
console.log('progression: ok')
