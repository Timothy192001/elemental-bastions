// Stage 2 put together: the profile, one purse for everything, camps and roster, skills, gear, looks, and what fights
// pay. In node: `localStorage` is a stand-in.
import assert from 'node:assert/strict'
import { ORDER } from '../../../game/elements.ts'
import { neighbours, normalizeSetup } from '../../../game/modes.ts'
import { roleCount, troopTotal } from '../../army/roster/index.ts'
import { arenaConfig } from '../../arena-gate/index.ts'
import { forge } from '../../blacksmith/index.ts'
import { FACTION_IDS, FACTION_NAMES, makeRng, toElement } from '../../core/index.ts'
import { MAX_LEVEL, getUpgradeCost } from '../../economy/upgrades/index.ts'
import { benchOf } from '../../hub/index.ts'
import { pickAiBase } from '../../matchmaking/queue/index.ts'
import { getMatchBand } from '../../matchmaking/rating/index.ts'
import { LOOKS, type ShardPurse } from '../../progression/cosmetics/index.ts'
import { addXp, skillPoints } from '../../progression/mastery/index.ts'
import { SKILL_TREES } from '../../progression/skills/index.ts'
import { queueTraining, soldiersOf } from '../../training/index.ts'
import { FIGHT_PAY, arenaFight, canPlay, endArena, endSiege, fightSetup, levelMilestones, siegeFight, type FightEnd } from './fights.ts'
import { PROFILE_KEY, loadProfile, normalizeProfile, saveProfile, type Profile } from './profile.ts'
import {
  bonusesOf, campOf, carry, craftExtra, earn, extrasFor, fromHub, gateStatus, gearEffects, heroEdge, hudState, learn, loadoutOf, openRanks,
  pay, rosterOf, settleTime, skillsOf, toHub, unlearn, upgrade, vaultOf,
} from './rules.ts'

const T0 = 1_800_000_000_000
const SAVE = { resources: { gold: 250, essence: 50 }, hero: { level: 1, xp: 0, skillPoints: 0 } } as unknown as Parameters<typeof normalizeProfile>[1]
const fresh = (): Profile => normalizeProfile(null, SAVE, T0)
const rich = (gold = 5e5, essence = 1e5): Profile => ({ ...fresh(), wallet: { ...fresh().wallet, gold, essence } })
const shardsIn = (n: number): ShardPurse & { n: number } => ({
  n, shards() { return this.n },
  change(by) { if (this.n + by < 0) return false; this.n += by; return true },
})
const end = (outcome: FightEnd['outcome'], more: Partial<FightEnd> = {}): FightEnd => ({ outcome, damage: 300, destroyed: outcome === 'win' ? 1 : 0.3, ...more })

const store = new Map<string, string>()
let full = false
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { if (full) throw new Error('full'); store.set(k, v) },
  removeItem: (k: string) => void store.delete(k),
} })

// ---- the profile ----
{
  const p = fresh()
  assert.equal(p.wallet.gold, 250, 'a fresh profile has the older save\'s purse')
  assert.equal(p.rating.lossStreak, 0)
  for (const junk of [null, 5, 'x', [], { wallet: 4, levels: { blacksmith: 1e9 }, skills: { stone: ['stone-hero-5', 7] }, camps: { stone: { queue: 'x' } }, rosters: { tide: null }, rating: { rating: NaN }, at: 'x' }]) {
    const q = normalizeProfile(junk, SAVE, T0)
    assert.ok(q.levels.blacksmith <= MAX_LEVEL && q.at === T0 && Number.isFinite(q.rating.rating), JSON.stringify(junk))
    assert.deepEqual(q.skills.stone, [], 'a skill without what it needs is not kept')
    for (const f of FACTION_IDS) { campOf(q, f); openRanks(q, f); loadoutOf(q, f); heroEdge(q, f) }
  }
  assert.equal(normalizeProfile({ at: T0 + 9e9 }, SAVE, T0).at, T0, 'a clock that was set back')
}

// ---- earning and spending, and that it stays ----
{
  let p = fresh()
  const cost = getUpgradeCost('citadel-vault', 2)!
  p = upgrade(p, 'citadel-vault')
  assert.equal(p.levels['citadel-vault'], 2)
  assert.equal(p.wallet.gold, 250 - cost.gold)
  assert.equal(p.wallet.essence, 50 - cost.essence)
  assert.equal(p.wallet.history.length > 0, true, 'the wallet remembers what it was for')
  assert.equal(upgrade(p, 'elemental-turrets'), p, 'too dear, or not yet: nothing happens')
  assert.equal(pay(p, { gold: 1e6 }, 'x'), null)
  const cap = vaultOf(p)
  const { profile: stuffed, added } = earn(p, { gold: 1e7, essence: 1e7 }, 'x')
  assert.equal(stuffed.wallet.gold, cap.gold, 'the vault is the cap')
  assert.equal(added.gold, cap.gold - p.wallet.gold)

  assert.equal(saveProfile(stuffed), true)
  assert.deepEqual(loadProfile(T0), normalizeProfile(JSON.parse(store.get(PROFILE_KEY)!), SAVE, T0))
  assert.equal(loadProfile(T0).wallet.gold, cap.gold, 'it persists')
  assert.equal(loadProfile(T0).levels['citadel-vault'], 2)
  assert.equal(JSON.parse(store.get('elemental-bases-save-v1')!).resources.gold, cap.gold, 'the older save has a copy')
  full = true
  assert.equal(saveProfile(p), false)
  assert.equal(loadProfile(T0).wallet.gold, p.wallet.gold, 'with no storage it lasts until the page closes')
  full = false
  assert.equal(saveProfile(p), true)

  let all = rich(1e9, 1e9)
  for (let i = 0; i < 100; i++) for (const id of ['citadel-vault', 'outer-walls', 'blacksmith', 'training-ground', 'elemental-turrets'] as const) all = upgrade(all, id)
  assert.ok(Object.values(all.levels).every((l) => l === MAX_LEVEL), 'every structure can reach the top')
}

// ---- training: from the camp into the roster ----
for (const f of FACTION_IDS) {
  let p = rich(400, 90)
  const [guard, caller] = soldiersOf(f)
  const h = toHub(p, f)
  const one = queueTraining(h.camps[f]!, guard.id, h.resources)
  if (!one.ok) throw new Error(one.reason)
  const r = queueTraining(one.ground, caller.id, one.resources)
  if (!r.ok) throw new Error(r.reason)
  p = fromHub(p, f, { ...h, resources: r.resources, camps: { [f]: r.ground } })
  assert.equal(p.wallet.gold, 400 - guard.cost.gold - caller.cost.gold, `${f}: paid from the one purse`)
  assert.equal(troopTotal(rosterOf(p, f).troops), 0)
  p = settleTime(normalizeProfile(JSON.parse(JSON.stringify(p)), SAVE, T0), T0 + 3600_000)
  assert.equal(troopTotal(rosterOf(p, f).troops), 2, `${f}: both are in the roster`)
  assert.equal(roleCount(rosterOf(p, f).troops, 'ranged'), 1)
  assert.equal(campOf(p, f).queue.length, 0)
  assert.deepEqual(settleTime(p, p.at), p, 'no time, no change')
  const again = toHub(p, f)
  assert.equal(troopTotal(rosterOf(fromHub(p, f, again), f).troops), 2, `${f}: writing back what was read trains nobody`)
  assert.equal(hudState(p, f, 3).army.ready, 2)
}

// ---- skill points: one pool, spent once ----
{
  let p: Profile = { ...fresh(), mastery: addXp(fresh().mastery, 1e7) }
  const had = skillPoints(p.mastery)
  assert.ok(had >= 27, 'a grown hero can fill a tree')
  const [first, second] = SKILL_TREES.tide
  assert.equal(learn(p, 'tide', second.id), p, 'not before what it needs')
  assert.ok(heroEdge(p, 'tide').locked.includes(first.moveId!))
  p = learn(p, 'tide', first.id)
  assert.equal(skillPoints(p.mastery), had - first.cost)
  assert.equal(skillsOf(p, 'stone').points, had - first.cost, 'the pool is shared by all trees')
  assert.ok(!heroEdge(p, 'tide').locked.includes(first.moveId!), 'a learned move works')
  p = learn(p, 'tide', second.id)
  assert.equal(learn(p, 'tide', second.id), p)
  const kept = normalizeProfile(JSON.parse(JSON.stringify(p)), SAVE, T0)
  assert.equal(skillPoints(kept.mastery), skillPoints(p.mastery), 'and stay spent')
  for (const n of SKILL_TREES.tide) p = learn(p, 'tide', n.id)
  assert.equal(skillsOf(p, 'tide').unlocked.length, 15, 'moves, formations and perks')
  assert.deepEqual(heroEdge(p, 'tide').locked, [])
  assert.ok(Object.values(bonusesOf(p, 'tide')).some((v) => v > 0))
  assert.ok(siegeFight(p, 'tide', 'attacker', pickAiBase(500, 4, 'tide')).tactics.length > 0, 'a siege is told the formations')
  p = unlearn(p, 'tide')
  assert.equal(skillPoints(p.mastery), had, 'all of it comes back')
  for (const f of FACTION_IDS) assert.equal(heroEdge(fresh(), f).locked.length, 5, 'the five moves of the tree are to be learned')
}

// ---- gear: both makers, one purse, one cap ----
for (const f of FACTION_IDS) {
  let p = rich()
  const h = toHub(p, f)
  const bench = forge(benchOf(h, f), { action: 'raise', blueprint: `${f}-hero-weapon`, design: 'edge' })
  p = fromHub(p, f, { ...h, resources: bench.resources, items: bench.items })
  assert.equal(p.items[`${f}-hero-weapon`].tier, 1)
  assert.equal(loadoutOf(p, f).weapon, `${f}-hero-weapon`, `${f}: a first weapon is carried at once`)
  assert.equal(extrasFor(f).length, 2)
  const before = p.wallet.gold
  for (const r of extrasFor(f)) p = craftExtra(p, f, r.id)
  assert.ok(p.wallet.gold < before)
  assert.equal(Object.keys(p.gear).length, 2)
  p = carry(p, f, 'weapon', `${f}-hero-weapon-2`)
  assert.equal(loadoutOf(p, f).weapon, `${f}-hero-weapon-2`)
  const fx = gearEffects(p, f)
  assert.ok(Object.values(fx.hero).some((v) => v !== 0) && Object.values(fx.army).some((v) => v !== 0))
  for (const v of [...Object.values(fx.hero), ...Object.values(fx.army)]) assert.ok(Math.abs(v) <= 15, 'never past the cap')
  const edge = heroEdge(p, f)
  assert.ok(edge.dealt > 0.8 && edge.dealt < 1.3 && edge.taken > 0.8 && edge.taken < 1.2 && edge.health > 0.8 && edge.health < 1.3)
  assert.equal(craftExtra(p, f, `${f}-hero-weapon`), p, 'the Blacksmith\'s own pieces are not made twice')
}

// ---- the Arena ----
{
  const purse = shardsIn(0)
  const one = arenaFight(arenaConfig('1v1', 'samurai', 'flame'), makeRng(1))
  assert.notEqual(one.foe, 'flame')
  assert.ok(canPlay(one.config) && !canPlay(arenaConfig('2v2', 'samurai', 'flame')) && !canPlay(arenaConfig('3v3', 'samurai', 'flame')))
  const p = fresh()
  const won = endArena(p, one, end('win'), T0, purse)
  const lost = endArena(p, one, end('loss'), T0, shardsIn(0))
  assert.ok(won.profile.mastery.xp + won.profile.mastery.level > 1 && won.lines.some((l) => l.includes('Mastery XP')))
  assert.ok(won.profile.wallet.gold > lost.profile.wallet.gold && lost.profile.wallet.gold > p.wallet.gold)
  assert.equal(purse.n, 5, 'the first win pays Shards')
  assert.equal(endArena(won.profile, one, end('win'), T0 + 1, purse).profile.cosmetics.claimed.length, 1)
  assert.equal(purse.n, 5, 'once')
  assert.equal(endArena(p, one, end('left'), T0, purse).profile, p, 'leaving pays nothing')
  assert.equal(won.profile.rating, p.rating, 'duels move no trophies')
  const drill = arenaFight(arenaConfig('training', 'master', 'flame'), makeRng(2))
  assert.ok(endArena(p, drill, end('left', { damage: FIGHT_PAY.drillDamage }), T0, purse).profile.mastery.xp > 0, 'training pays by what was struck')
  assert.equal(endArena(p, drill, end('left', { damage: 0 }), T0, purse).profile, p)
  // a day of quick wins pays less and less
  let q = p
  const gains: number[] = []
  for (let i = 0; i < 12; i++) {
    const g = q.wallet.gold
    q = { ...endArena(q, one, end('win'), T0 + i * 60_000, purse).profile, levels: q.levels }
    gains.push(q.wallet.gold - g)
    q = { ...q, wallet: { ...q.wallet, gold: 0 } }
  }
  assert.ok(gains[11] < gains[0], 'grinding is worth less')
}

// ---- sieges ----
for (const side of ['attacker', 'defender'] as const) {
  const drawn = pickAiBase(0, 7, 'gale')
  const p = fresh()
  const f = siegeFight(p, 'gale', side, drawn)
  assert.notEqual(f.opponent.faction, 'gale')
  assert.ok(f.level >= 1 && f.level <= 10)
  const purse = shardsIn(0)
  const won = endSiege(p, f, end('win', { destroyed: side === 'attacker' ? 1 : 0.2 }), T0, purse, makeRng(3))
  assert.ok(won.profile.rating.rating > p.rating.rating, `${side}: trophies up`)
  assert.ok(won.profile.wallet.gold > p.wallet.gold && won.profile.wallet.essence > p.wallet.essence)
  assert.ok(won.profile.mastery.xp > 0 || won.profile.mastery.level > 1)
  assert.equal(purse.n, 8)
  if (side === 'attacker') assert.ok(troopTotal(rosterOf(won.profile, 'gale').troops) > 0, 'a won attack brings recruits')
  let q: Profile = { ...won.profile, rating: { rating: 1000, lossStreak: 0 } }
  const drops: number[] = []
  for (let i = 0; i < 4; i++) {
    const was = q.rating.rating
    q = endSiege({ ...q, rating: { ...q.rating, rating: 1000 } }, f, end(i % 2 ? 'left' : 'loss'), T0 + i, purse, makeRng(i)).profile
    drops.push(1000 - q.rating.rating)
    assert.ok(q.wallet.gold >= 0 && was >= 0)
  }
  assert.ok(drops[0] > 0, 'a loss, or leaving, costs trophies')
  assert.ok(drops[3] <= drops[0], 'a losing streak never costs more')
  assert.ok(getMatchBand(1000, 4).target < getMatchBand(1000, 0).target, 'and easier bases are looked for')
  assert.equal(q.rating.lossStreak, 4)
  assert.equal(endSiege(q, f, end('win'), T0, purse, makeRng(1)).profile.rating.lossStreak, 0)
  const g = gateStatus(q, { attack: { squadReady: 0, squadSize: 0, trophiesWin: 0, trophiesLose: 0, waitSeconds: null, aiAfterSeconds: 0 }, defense: { walls: 1, turretsReady: 0, turretsTotal: 0 } } as never)
  assert.ok(g.attack.trophiesWin > 0 && g.attack.trophiesLose >= 0)
}

// ---- each fight is a match the game accepts as asked ----
for (const f of FACTION_IDS) {
  const el = toElement(f)
  const near = neighbours(el)
  for (let seed = 0; seed < 12; seed++) {
    const drawn = pickAiBase(900, seed, f)
    for (const side of ['attacker', 'defender'] as const) {
      const fight = siegeFight(fresh(), f, side, drawn)
      const asked = fightSetup(fight, near)
      const got = normalizeSetup(asked, el)
      for (const [k, v] of Object.entries(asked)) assert.deepEqual((got as unknown as Record<string, unknown>)[k], v, `${f} ${side}: ${k}`)
      if (side === 'attacker') assert.notEqual(got.ally, toElement(fight.opponent.faction), 'the base attacked is not an ally')
    }
  }
  for (const mode of ['1v1', 'training'] as const) {
    const asked = fightSetup(arenaFight(arenaConfig(mode, 'master', f), makeRng(4)), near)
    const got = normalizeSetup(asked, el)
    assert.deepEqual(got.duel, asked.duel)
    assert.equal(got.mode, 'duel')
  }
}

// ---- Shards buy looks and nothing else ----
{
  const purse = shardsIn(0)
  const grown: Profile = { ...fresh(), mastery: { ...fresh().mastery, level: 26 } }
  const r = levelMilestones({ profile: grown, lines: [] }, purse)
  assert.equal(purse.n, 25)
  assert.equal(r.lines.length, 2)
  assert.equal(levelMilestones(r, purse).profile, r.profile, 'once for good')
  assert.equal(r.profile.wallet.shards, 0, 'the wallet holds no Shards: they have one home')
  const worn = LOOKS.map((l) => l.id)
  const dressed: Profile = { ...grown, cosmetics: { ...grown.cosmetics, owned: worn } }
  for (const f of FACTION_IDS) assert.deepEqual(heroEdge(dressed, f), heroEdge(grown, f), 'a look changes nothing in a fight')
}

assert.deepEqual(FACTION_IDS.map((f) => FACTION_NAMES[f]).sort(), ['Flame', 'Gale', 'Stone', 'Tide'])
assert.equal(ORDER.length, 4)
console.log('stage 2: ok')

// (stone and housing are in this profile; what earns and spends them is a feature, and its test runs from here)
await import('../../../features/one-player-loop-rewards/one-player-loop-rewards.test.ts')
