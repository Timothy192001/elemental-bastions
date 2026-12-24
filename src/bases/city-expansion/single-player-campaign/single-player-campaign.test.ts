import assert from 'node:assert/strict'
import { newRoster, troopCounts, buildSiegeSquads } from '../../army/roster/index.ts'
import { resolveTheme } from '../../city-details/banners-emblems-water/theme.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { siegeFight } from '../../integration/stage2/fights.ts'
import { normalizeProfile } from '../../integration/stage2/profile.ts'
import { aiBasePower } from '../../matchmaking/ai-bases/index.ts'
import { BASE_LOOKS, LOOK_SLOTS, cityPalette } from './campaignLooks.ts'
import {
  CAMPAIGN, MISSIONS, MOST_STARS, STAR_IDS, TIERS, campaignWon, missionBase, missionLock, missionOf, missionResult, mostFallen,
  nextMission, starCount, starsOf, type CampaignMission, type MissionId, type StarId, type Stars,
} from './campaignMissions.ts'
import {
  CAMPAIGN_KEY, campaignPalette, collectOwed, finishMission, loadCampaign, newCampaign, normalizeCampaign, recordMission, saveCampaign, toggleLook,
} from './campaignSave.ts'

const store = new Map<string, string>()
let full = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      store.set(k, v)
    },
  },
})
const get = (id: MissionId): CampaignMission => missionOf(id)!
const same = (a: unknown, b: unknown, why?: string): void => assert.deepEqual(a, b, why)

// ---- the twelve missions ----
assert.equal(MISSIONS.length, 12)
assert.equal(MOST_STARS, 36)
for (const f of FACTION_IDS) same(MISSIONS.filter((m) => m.faction === f).map((m) => m.tier), TIERS, `${f} has one of each, in order`)
assert.equal(new Set(MISSIONS.map((m) => m.name)).size, 12)
MISSIONS.forEach((m, i) => {
  const base = missionBase(m)
  assert.equal(base.faction, m.faction)
  assert.ok(m.preset.name === m.name && m.preset.faction === m.faction)
  if (!i) return
  const was = MISSIONS[i - 1]
  assert.ok(aiBasePower(base) > aiBasePower(missionBase(was)), `${m.name} is harder than ${was.name}`)
  assert.ok(base.trophies > missionBase(was).trophies, `${m.name}: a better commander`)
  assert.ok(m.loot.gold > was.loot.gold && m.loot.essence > was.loot.essence && m.shards >= was.shards, `${m.name} pays more`)
})

// The siege that is started is the mission shown on the map.
{
  const profile = normalizeProfile(null, { resources: { gold: 0, essence: 0 }, hero: { level: 1 } } as never, 1)
  for (const m of MISSIONS) {
    const fight = siegeFight(profile, 'tide', 'attacker', m.preset)
    same(fight.opponent, missionBase(m))
    assert.equal(fight.name, m.name)
  }
}

// ---- stars ----
{
  const m = get('tide-keep')
  const run = { won: true, seconds: m.swift, sent: 10, fallen: mostFallen(m, 10) }
  same(starsOf(m, run), STAR_IDS)
  same(starsOf(m, { ...run, seconds: m.swift + 1 }), ['win', 'spared'])
  same(starsOf(m, { ...run, fallen: run.fallen + 1 }), ['win', 'swift'])
  same(starsOf(m, { ...run, won: false }), [], 'a lost siege has no star, however quick')
  same(starsOf(m, { won: true, seconds: NaN, sent: 0, fallen: 0 }), ['win'], 'nothing measured, nothing won')
  assert.equal(mostFallen({ ...m, spared: 0.29 }, 100), 29, 'no rounding error takes a soldier away')
}
{
  // soldiers are counted from the squads that marched
  const roster = newRoster(30)
  roster.troops.vanguard[1] = 5
  roster.troops.ranged[2] = 4
  const fallen = troopCounts()
  fallen.vanguard[1] = 2
  same(missionResult(true, 90, buildSiegeSquads(roster), fallen), { won: true, seconds: 90, sent: 9, fallen: 2 })
}

// ---- what opens what ----
const held = (...list: [MissionId, readonly StarId[]][]): Stars => Object.fromEntries(list)
{
  same(MISSIONS.filter((m) => !missionLock({}, m)).map((m) => m.tier), ['outpost', 'outpost', 'outpost', 'outpost'])
  assert.equal(missionLock({}, get('gale-keep')), 'Take Kitewatch Post first')
  assert.equal(missionLock(held(['gale-outpost', ['win']]), get('gale-keep')), null)
  assert.ok(missionLock(held(['gale-outpost', ['win']]), get('tide-keep')), 'another land does not open it')
  const eight = held(...MISSIONS.slice(0, 8).map((m): [MissionId, readonly StarId[]] => [m.id, ['win']]))
  assert.equal(missionLock(eight, get('stone-citadel')), 'Win 2 more stars anywhere')
  const nine = { ...eight, 'gale-keep': ['win', 'swift'] } as Stars
  assert.equal(missionLock(nine, get('stone-citadel')), 'Win 1 more star anywhere')
  assert.equal(missionLock({ ...nine, 'tide-keep': ['win', 'swift'] }, get('stone-citadel')), null)
  assert.ok(CAMPAIGN.citadelStars <= 8 * STAR_IDS.length, 'the stars can be had without a citadel')
  assert.equal(missionLock(held(['stone-citadel', ['win']]), get('stone-citadel')), null, 'taken once, open for good')

  // winning whatever is shown next, with every star, takes the whole campaign from the easiest to the hardest
  let stars: Stars = {}
  const order: MissionId[] = []
  while (!campaignWon(stars)) {
    const m = nextMission(stars)
    assert.equal(missionLock(stars, m), null)
    order.push(m.id)
    stars = { ...stars, [m.id]: STAR_IDS }
  }
  same(order, MISSIONS.map((m) => m.id))
  assert.equal(starCount(stars), MOST_STARS)
  assert.equal(nextMission(stars).id, 'stone-citadel')
}

// ---- keeping a run ----
{
  const m = get('flame-outpost')
  const slow = recordMission(newCampaign(), m, { won: true, seconds: 400.2, sent: 10, fallen: 10 })
  same(slow.fresh, ['win'])
  same(slow.save.owed, { ...m.loot, shards: 0 })
  assert.equal(slow.save.best[m.id], 401)
  const quick = recordMission(slow.save, m, { won: true, seconds: 100, sent: 10, fallen: 10 })
  same(quick.fresh, ['swift'], 'a star that was missed comes with a later run')
  same(quick.save.owed, { ...m.loot, shards: m.shards }, 'and the win is not paid twice')
  const careful = recordMission(quick.save, m, { won: true, seconds: 300, sent: 10, fallen: 0 })
  same(careful.save.stars[m.id], STAR_IDS, 'stars add up over runs')
  assert.equal(careful.save.best[m.id], 100, 'the best time stays')
  const lost = recordMission(careful.save, m, { won: false, seconds: 10, sent: 10, fallen: 0 })
  assert.equal(lost.save, careful.save, 'a loss changes nothing')
}

// ---- looks ----
{
  assert.equal(BASE_LOOKS.length, 12)
  for (const m of MISSIONS) assert.ok(BASE_LOOKS.some((l) => l.id === m.look), `${m.name} gives a look that exists`)
  for (const slot of LOOK_SLOTS) assert.equal(BASE_LOOKS.filter((l) => l.slot === slot).length, 4)
  const s = normalizeCampaign({ stars: { 'gale-outpost': STAR_IDS, 'tide-outpost': STAR_IDS, 'tide-keep': ['win'] } })
  assert.equal(toggleLook(s, 'tide-keep'), s, 'no look without its star')
  const one = toggleLook(s, 'gale-outpost')
  const other = toggleLook(one, 'tide-outpost')
  same(other.worn, { banners: 'tide-outpost' }, 'one of each kind')
  same(toggleLook(other, 'tide-outpost').worn, {}, 'and down again')
  // the palette goes into the city's own theme as it is, and leaves the rest alone
  const plain = resolveTheme('flame').palette
  const dressed = resolveTheme({ faction: 'flame', palette: cityPalette(other.worn) }).palette
  assert.notEqual(dressed.field, plain.field)
  assert.equal(dressed.stone, plain.stone)
  same(resolveTheme({ faction: 'flame', palette: cityPalette({}) }).palette, plain)
}

// ---- damaged saves ----
for (const bad of [null, 7, 'x', [], { stars: 3 }, { stars: { 'gale-outpost': 'win', nowhere: ['win'] }, best: [], worn: 1, owed: { gold: -5, essence: 'a', shards: NaN } }]) {
  same(normalizeCampaign(bad), newCampaign())
}
same(normalizeCampaign({ stars: { 'gale-outpost': ['swift', 'spared'] } }).stars, {}, 'no star without the win')
same(normalizeCampaign({ stars: { 'gale-outpost': ['spared', 'win', 'win', 'gold'] } }).stars, { 'gale-outpost': ['win', 'spared'] })
same(normalizeCampaign({ worn: { banners: 'gale-outpost' } }).worn, {}, 'a look that was not won comes down')

// ---- storage and paying ----
{
  const purse = { gold: 0, essence: 0, shards: 0 }
  let room = 100
  let shop = true
  const vault = {
    pay(g: Readonly<{ gold: number; essence: number }>) {
      const gold = Math.min(g.gold, room - purse.gold)
      purse.gold += gold
      purse.essence += g.essence
      return { gold, essence: g.essence }
    },
    addShards(n: number) {
      if (shop) purse.shards += n
      return shop
    },
  }
  const m = get('gale-outpost')
  const lines = finishMission(m, { won: true, seconds: 60, sent: 8, fallen: 0 }, vault)
  same(lines, ['Kitewatch Post: 3 of 3 stars', 'campaign reward 100 gold, 40 essence, 2 Shards', 'new base look: Kitetail Banners', '140 gold kept until there is room'])
  same(loadCampaign().owed, { gold: 140, essence: 0, shards: 0 })
  assert.ok(store.has(CAMPAIGN_KEY))
  room = 1000
  same(collectOwed(vault), { gold: 140, essence: 0, shards: 0 })
  same(collectOwed(vault), { gold: 0, essence: 0, shards: 0 }, 'paid once')
  same(finishMission(m, { won: true, seconds: 60, sent: 8, fallen: 0 }, vault), ['Kitewatch Post: 3 of 3 stars, none new'])
  same(finishMission(m, { won: false, seconds: 60, sent: 8, fallen: 0 }, vault), [])
  same(purse, { gold: 240, essence: 40, shards: 2 })
  shop = false
  finishMission(get('tide-outpost'), { won: true, seconds: 60, sent: 8, fallen: 8 }, vault)
  assert.equal(loadCampaign().owed.shards, 2, 'Shards the shop would not take are kept')
  saveCampaign(toggleLook(loadCampaign(), 'gale-outpost'))
  assert.equal(campaignPalette().field, 0xf0ead8)

  // a device that keeps nothing: it lasts until the page closes
  full = true
  assert.equal(saveCampaign(newCampaign()), false)
  same(loadCampaign(), newCampaign())
  full = false
  assert.equal(saveCampaign(newCampaign()), true)
  store.set(CAMPAIGN_KEY, '{oh')
  same(loadCampaign(), newCampaign())
}

console.log('single-player campaign: ok')
