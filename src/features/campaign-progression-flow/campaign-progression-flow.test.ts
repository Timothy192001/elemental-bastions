// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/campaign-progression-flow/campaign-progression-flow.test.ts
import assert from 'node:assert/strict'
import { CAMPAIGN, missionLock, missionOf, type StarId, type Stars } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { starterLevels, type BuildingLevels } from '../../bases/economy/upgrades/index.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { PROFILE_KEY, loadProfile, saveProfile } from '../../bases/integration/stage2/profile.ts'
import { campOf } from '../../bases/integration/stage2/rules.ts'
import type { FeatureContext } from '../types.ts'
import { CampaignRanks } from './live.ts'
import { freePlace } from './page.ts'
import { createCampaignProgression } from './register.ts'
import { RANKS, addWin, armyCapOf, missing, newProgress, normalizeProgress, opened, raise, reached, tierOf, type Progress, type Win, type WinKind } from './rules.ts'
import { PROGRESS_KEY, loadProgress, newGameBegun, saveProgress } from './store.ts'
import { WinWatch, matchWin } from './watch.ts'

const levels = (citadel = 1, training = 1): BuildingLevels => ({ ...starterLevels(), 'citadel-vault': citadel, 'training-ground': training })
const play = (p: Progress, ...w: readonly (readonly [WinKind, FactionId | null, number])[]): Progress =>
  w.reduce((q, [kind, over, n]) => Array.from({ length: n }).reduce<Progress>((r) => addWin(r, { kind, over }), q), p)

// ---- the ranks ----
for (let i = 1; i < RANKS.length; i++) {
  const [a, b] = [RANKS[i - 1], RANKS[i]]
  for (const k of ['wins', 'sieges', 'citadel', 'training'] as const) assert.ok(b[k] > a[k], `${b.name}: ${k}`)
  assert.ok(b.rivals > a.rivals && b.stars < a.stars && b.sieges <= b.wins, b.name)
}
assert.deepEqual(RANKS.map((r) => armyCapOf(raise(levels(), r))), [20, 30, 40, 50, 60], 'from 20 soldiers to 60')
assert.deepEqual(RANKS.map((r) => tierOf(raise(levels(), r))), [1, 1, 2, 2, 3], 'the base goes through its three tiers')
assert.equal(RANKS[0].stars, CAMPAIGN.citadelStars, 'a new player finds the map as it is')

let p = newProgress()
assert.equal(p.rank, 1)
p = play(p, ['duel', 'tide', 30])
assert.equal(p.rank, 1, 'duels alone do not raise a base')
assert.equal(missing(p), '1 more siege')
p = play(p, ['attack', 'tide', 1])
assert.equal(p.rank, 2)
assert.equal(missing(p), '1 more siege · beat 1 of Stone, Flame, Gale')
p = play(p, ['defend', null, 9])
assert.equal(p.rank, 2, 'one faction beaten again and again is not enough')
p = play(p, ['duel', 'stone', 1])
assert.equal(p.rank, 3)
p = play(p, ['duel', 'flame', 1])
assert.equal(p.rank, 4)
assert.equal(missing(p), 'beat Gale')
p = play(p, ['attack', 'gale', 1])
assert.equal(p.rank, RANKS.length)
assert.equal(missing(p), '')
assert.equal(play(p, ['duel', 'gale', 1]).rank, RANKS.length)
const quick = play(newProgress(), ['duel', 'tide', 2], ['defend', null, 1])
assert.equal(quick.rank, 2, 'a raid held is a siege')

// what was bought is never taken away
const rich = levels(9, 10)
assert.equal(raise(rich, RANKS[4]), rich)
assert.deepEqual(raise(levels(1, 7), RANKS[2]), levels(4, 7))
assert.deepEqual(opened(levels(), levels(2, 2), RANKS[0], RANKS[1]), ['Citadel Vault level 2', 'Army cap 30', 'Grand Citadels open at 8 stars'])
assert.deepEqual(opened(rich, rich, RANKS[0], RANKS[1]), ['Grand Citadels open at 8 stars'], 'only what is new')

// ---- saves ----
for (const junk of [null, 'x', [], 7, { rank: 'a', wins: 3, beaten: [] }]) assert.deepEqual(normalizeProgress(junk), newProgress())
assert.deepEqual(normalizeProgress({ rank: 99, wins: { duel: -4, attack: 2.9, defend: NaN }, beaten: { tide: 1, moon: 5 } }), {
  rank: 5, wins: { duel: 0, attack: 2, defend: 0 }, beaten: { tide: 1, stone: 0, flame: 0, gale: 0 },
})
assert.equal(normalizeProgress({ ...p, rank: 1 }).rank, 5, 'the wins speak for themselves')
assert.equal(reached(newProgress()), 1)

// ---- where the note may lie ----
const area = { x: 0, y: 0, w: 400, h: 300 }
assert.deepEqual(freePlace(100, 40, area, []), { x: 150, y: 0 })
assert.deepEqual(freePlace(100, 40, area, [{ x: 140, y: 0, w: 60, h: 30 }]), { x: 0, y: 0 })
assert.equal(freePlace(100, 40, area, [area]), null)
assert.equal(freePlace(500, 40, area, []), null)

// ---- a small page and device ----
const store = new Map<string, string>()
let refuses = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem(k: string, v: string) {
      if (refuses) throw new Error('full')
      store.set(k, v)
    },
    removeItem: (k: string) => void store.delete(k),
  },
})
class El {
  dataset: Record<string, string> = {}
  style: Record<string, string> = {}
  classes = new Set<string>()
  classList = { add: (c: string) => this.classes.add(c), remove: (c: string) => this.classes.delete(c), contains: (c: string) => this.classes.has(c) }
  className = ''
  textContent = ''
  hidden = true
  gone = false
  kids: unknown[] = []
  setAttribute(): void {}
  append(...k: unknown[]): void { this.kids.push(...k) }
  replaceChildren(...k: unknown[]): void { this.kids = k }
  contains(): boolean { return false }
  getBoundingClientRect() { return { x: 0, y: 0, width: 200, height: 50, bottom: 50, top: 0 } }
  querySelectorAll(): El[] { return [] }
  remove(): void { this.gone = true }
}
const made: El[] = []
const end = new El()
Object.assign(globalThis, {
  innerWidth: 390, innerHeight: 844,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  document: {
    body: new El(), head: new El(),
    createElement: () => { const e = new El(); made.push(e); return e },
    getElementById: (id: string) => (id === 'end' ? end : null),
    getElementsByClassName: () => [],
    querySelector: () => null, querySelectorAll: () => [],
  },
})

// ---- which fights count ----
interface Game { mode: string; phase: string; element: string; siege: unknown; raid: unknown; duel: unknown }
const game: Game = { mode: 'menu', phase: 'menu', element: 'water', siege: null, raid: null, duel: { foe: 'fire', dojo: null } }
const ctx = {
  get mode() { return game.mode },
  get phase() { return game.phase },
  get element() { return game.element },
  hook: (name: string) => ({ siegeMatch: game.siege, cityRaid: game.raid, snapshot: { setup: { duel: game.duel } } })[name],
} as unknown as FeatureContext

game.mode = 'duel'
assert.deepEqual(matchWin(ctx, true), { kind: 'duel', over: 'flame' })
assert.equal(matchWin(ctx, false), null)
game.duel = { foe: 'rival-air', dojo: null }
assert.deepEqual(matchWin(ctx, true), { kind: 'duel', over: 'gale' }, 'a named rival')
game.duel = { foe: 'water', dojo: null }
assert.deepEqual(matchWin(ctx, true), { kind: 'duel', over: 'stone' }, 'the game puts another in place of your own')
game.duel = { foe: 'fire', dojo: 'bot' }
assert.equal(matchWin(ctx, true), null, 'the Dojo is practice')
const siege = (player: string | null, winner: string) => ({ o: { player, attacker: 'tide', defender: 'stone' }, result: { winner } })
game.siege = siege('attacker', 'attacker')
assert.deepEqual(matchWin(ctx, true), { kind: 'attack', over: 'stone' })
game.siege = siege('defender', 'defender')
assert.deepEqual(matchWin(ctx, true), { kind: 'defend', over: 'tide' })
for (const s of [siege('defender', 'attacker'), siege(null, 'attacker')]) {
  game.siege = s
  assert.equal(matchWin(ctx, true), null)
}
game.siege = null
for (const [mode, kind] of [['siege', 'attack'], ['assault', 'attack'], ['stand', 'defend'], ['trial', null], ['conquest', null]] as const) {
  game.mode = mode
  assert.equal(matchWin(ctx, true)?.kind ?? null, kind, mode)
}

const seen: Win[] = []
const watch = new WinWatch((w) => seen.push(w))
const frames = (o: Partial<Game>, n = 3): void => {
  Object.assign(game, o)
  for (let i = 0; i < n; i++) watch.update(ctx)
}
game.duel = { foe: 'fire', dojo: null }
end.dataset.result = 'win'
end.hidden = false
frames({ mode: 'duel', phase: 'play' })
frames({ phase: 'ended' })
assert.equal(seen.length, 1, 'once an end screen')
frames({ phase: 'play' })
frames({ phase: 'ended' })
assert.equal(seen.length, 2, 'a rematch counts again')
frames({ phase: 'play' })
frames({ mode: 'menu', phase: 'menu' })
assert.equal(seen.length, 2, 'one that is left does not')
const raid = { raid: { over: false, phase: 'wave' } }
frames({ mode: 'city', raid })
assert.ok(watch.raiding)
Object.assign(raid.raid, { over: true, phase: 'held' })
frames({})
assert.deepEqual(seen.slice(2), [{ kind: 'defend', over: null }])
frames({ raid: { raid: { over: true, phase: 'lost' } } })
assert.equal(seen.length, 3)
frames({ mode: 'menu', phase: 'menu', raid: null })

// ---- in the game: the base, the map and the save ----
/** Ten stars are not there: `n` of them, both missions before the citadel among them. */
const stars = (n: number): Stars => {
  const all: StarId[] = ['win', 'swift', 'spared']
  return { 'gale-outpost': all.slice(0, Math.min(3, n - 1)), 'gale-keep': all.slice(0, Math.max(1, n - 3)) } as Stars
}
const citadel = missionOf('gale-citadel')!
saveProfile({ ...loadProfile(Date.now()), rosters: {} })
const ranks = new CampaignRanks()
assert.notEqual(missionLock(stars(6), citadel), null)
const win = (kind: WinKind, over: FactionId | null, n = 1): void => { for (let i = 0; i < n; i++) ranks.won({ kind, over }) }
win('duel', 'tide', 5)
win('attack', 'tide')
assert.equal(loadProgress().rank, 2)
assert.equal(campOf(stage2.load(), 'tide').cap, 30, 'the Training Ground itself has the room')
win('attack', 'stone')
assert.equal(loadProgress().rank, 3)
for (const f of FACTION_IDS) assert.equal(campOf(stage2.load(), f).cap, 40, f)
assert.equal(tierOf(stage2.load().levels), 2)
assert.equal(missionLock(stars(6), citadel), null, 'a Grand Citadel has opened')
const told = made.find((e) => e.className === 'ebcg-note')!
for (let i = 0; i < 30; i++) ranks.update(ctx, 0.1)
assert.ok(told.classes.has('on'))
assert.match((told.kids[0] as El).textContent, /rank 2/, 'each rank is told, in turn')
for (let i = 0; i < 90; i++) ranks.update(ctx, 0.1)
assert.match((told.kids[0] as El).textContent, /rank 3: Stronghold/)
assert.equal(told.kids[1], 'Base tier 2 · Army cap 40 · Grand Citadels open at 6 stars.')
game.mode = 'duel'
game.phase = 'play'
ranks.update(ctx, 0.1)
assert.ok(!told.classes.has('on'), 'not in a fight')
Object.assign(game, { mode: 'menu', phase: 'menu' })

// gold and everything else is left alone, and another start of the page has it all again
assert.equal(JSON.parse(store.get(PROGRESS_KEY)!).version, 1)
ranks.dispose()
assert.equal(CAMPAIGN.citadelStars, 10, 'the map has its own number back')
assert.ok(told.gone)
const purse = stage2.load().wallet
saveProfile({ ...stage2.load(), levels: levels() }) // (an older copy of the base was put back)
const again = new CampaignRanks()
assert.equal(CAMPAIGN.citadelStars, 6)
assert.equal(armyCapOf(stage2.load().levels), 40)
assert.deepEqual(stage2.load().wallet, purse)

// New game: the title screen leaves only the looks
again.onMode('menu')
assert.equal(loadProgress().rank, 3)
store.set(PROFILE_KEY, JSON.stringify({ cosmetics: {} }))
again.onMode('city')
assert.deepEqual(loadProgress(), newProgress())
assert.deepEqual(stage2.load().levels, starterLevels())
assert.equal(CAMPAIGN.citadelStars, 10)
again.won({ kind: 'duel', over: 'tide' })
again.onMode('base')
assert.equal(loadProgress().wins.duel, 1, 'it begins anew only once')
again.dispose()

// a device that keeps nothing, and one with nonsense in it
refuses = true
assert.equal(saveProgress(play(newProgress(), ['duel', 'tide', 2])), false)
assert.equal(loadProgress().wins.duel, 2, 'it lasts until the page closes')
refuses = false
assert.ok(saveProgress(newProgress()))
store.set(PROGRESS_KEY, '{')
store.set(PROFILE_KEY, '{')
assert.deepEqual(loadProgress(), newProgress())
assert.equal(newGameBegun(), false)

// ---- the plugin ----
const plugin = createCampaignProgression()
const off = plugin.mount!(ctx) as () => void
off()
await new Promise((r) => setTimeout(r, 50))
assert.equal(plugin.live, null, 'taken off before it came')
const off2 = plugin.mount!(ctx) as () => void
await new Promise((r) => setTimeout(r, 50))
assert.ok(plugin.live)
plugin.update!(ctx, 0.016)
off2()
assert.equal(plugin.live, null)
assert.equal(CAMPAIGN.citadelStars, 10)

console.log('campaign-progression-flow: ok')
