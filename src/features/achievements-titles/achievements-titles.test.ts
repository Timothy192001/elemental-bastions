// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/achievements-titles/achievements-titles.test.ts
import assert from 'node:assert/strict'
import type { FeatureContext } from '../types.ts'
import {
  ACHIEVEMENTS, FIRM_GATE, GROUP_IDS, MILESTONES, afterDefense, afterDuel, freeSpot, newBook, newCounts, newStanding, normalizeBook, readMedals, settle, titles, wear,
  type Book, type DefenseEnd, type DuelEnd, type Standing,
} from './rules.ts'
import { BASE_KEY, BOOK_KEY, DOJO_KEY, StandingReader, cityKey, loadBook, saveBook } from './store.ts'
import { FightWatch } from './watch.ts'

const NOW = '2026-12-24T00:00:00.000Z'
const names = (b: Book): string[] => Object.keys(b.unlocked).sort()
const reached = (c = newCounts(), s = newStanding()): string[] => names(settle({ ...newBook(), counts: c }, s, NOW).book)

// ---- the list ----
assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length)
const all = titles(newBook()).map((t) => t.name)
assert.equal(new Set(all).size, all.length, 'no title twice')
for (const g of GROUP_IDS) assert.ok(ACHIEVEMENTS.filter((a) => a.group === g).length >= 4, g)
assert.deepEqual(reached(), [], 'nothing for nothing')

// ---- duels ----
const duel = (o: Partial<DuelEnd> = {}): DuelEnd => ({ faction: 'flame', won: true, rounds: 3, lost: 1, master: false, ...o })
let c = afterDuel(newCounts(), duel())
assert.deepEqual(reached(c), ['duel-1'])
for (let i = 0; i < 3; i++) c = afterDuel(c, duel())
c = afterDuel(c, duel({ won: false }))
assert.equal(c.streak, 0)
assert.equal(c.bestStreak, 4)
for (let i = 0; i < 5; i++) c = afterDuel(c, duel())
assert.deepEqual(reached(c), ['duel-1', 'duel-streak'], 'a lost duel starts the row anew')
assert.equal(afterDuel(newCounts(), duel({ rounds: 1, lost: 0 })).cleanDuels, 0, 'one round is no clean sweep')
assert.deepEqual(reached(afterDuel(newCounts(), duel({ lost: 0, master: true }))), ['duel-1', 'duel-clean', 'duel-master'])
assert.ok(reached((['flame', 'tide', 'stone', 'gale'] as const).reduce((n, faction) => afterDuel(n, duel({ faction })), newCounts())).includes('duel-four'))

// ---- defenses ----
const raid = (o: Partial<Extract<DefenseEnd, { kind: 'raid' }>> = {}): DefenseEnd => ({ kind: 'raid', faction: 'tide', held: true, felled: 140, gate: 0.4, ...o })
assert.deepEqual(reached(afterDefense(newCounts(), raid())), ['hold-1'])
assert.deepEqual(reached(afterDefense(newCounts(), raid({ gate: FIRM_GATE }))), ['hold-1', 'hold-firm'])
assert.deepEqual(reached(afterDefense(newCounts(), { kind: 'siege', held: true })), ['hold-1', 'hold-siege'])
assert.deepEqual(reached(afterDefense(newCounts(), { kind: 'stand', held: true })), ['hold-1'])
const lost = afterDefense(newCounts(), raid({ held: false, felled: 500, gate: 1 }))
assert.deepEqual(reached(lost), ['hold-felled'], 'raiders count in a lost raid, the raid does not')

// ---- dojo and city ----
const with_ = (s: Partial<Standing>): string[] => reached(newCounts(), { ...newStanding(), ...s })
assert.deepEqual(with_(readMedals({ parry: { best: 700, medal: 'silver' }, flow: 3 })), ['dojo-1'])
assert.deepEqual(with_(readMedals({ parry: { best: 960, medal: 'gold' }, flow: { best: 500, medal: 'bronze' }, flip: { best: 500, medal: 'bronze' } })), ['dojo-1', 'dojo-950', 'dojo-all', 'dojo-gold'])
assert.deepEqual(readMedals('junk'), { medals: [0, 0, 0], bestTrial: 0 })
const b = (kind: string, level = 1) => ({ kind, level })
const cities = (o: Partial<Standing['cities']>): Partial<Standing> => ({ cities: { ...newStanding().cities, ...o } })
assert.deepEqual(with_(cities({ gale: [null, b('tower'), null] })), ['city-1'])
assert.deepEqual(with_(cities({ gale: [b('a'), b('b'), b('c')], tide: [b('d'), b('e'), b('f')] })), ['city-1'], 'six in two cities are not six in one')
assert.deepEqual(with_(cities({ gale: ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => b(k, 3)) })), ['city-1', 'city-6', 'city-kinds', 'city-max'])
assert.deepEqual(with_({ levels: [5, 5, 5, 5, 4] }), [])
assert.deepEqual(with_({ levels: [5, 6, 5, 10, 5] }), ['city-base'])

// ---- settling, titles ----
const everything = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, NOW]))
const { book, fresh } = settle({ ...newBook(), counts: c }, newStanding(), NOW)
assert.deepEqual(fresh.map((u) => u.titles), [['Duelist'], ['Unbeaten']])
const again = settle(book, newStanding(), 'later')
assert.ok(again.book === book && !again.fresh.length, 'told once')
assert.equal(wear(book, 'Duelist').worn, 'Duelist')
assert.ok(wear(book, 'Dojo Master') === book, 'not earned')
assert.equal(wear(wear(book, 'Duelist'), null).worn, null)
const { [ACHIEVEMENTS[0].id]: _, ...eleven } = Object.fromEntries(ACHIEVEMENTS.slice(0, MILESTONES[0].count).map((a) => [a.id, NOW]))
assert.deepEqual(settle({ ...newBook(), unlocked: eleven, counts: afterDuel(newCounts(), duel()) }, newStanding(), NOW).fresh[0].titles, ['Duelist', 'Renowned'])
assert.ok(titles({ unlocked: everything }).every((t) => t.earned))

// ---- what the device holds ----
assert.deepEqual(normalizeBook(null), newBook())
assert.deepEqual(normalizeBook(JSON.parse(JSON.stringify(wear(book, 'Duelist')))), wear(book, 'Duelist'))
const odd = normalizeBook({ counts: { duelWins: -4, streak: 7.9, duelsBy: [], felled: 'x' }, unlocked: { 'duel-1': 5, nope: NOW }, worn: 'Duelist' })
assert.equal(odd.counts.duelWins, 0)
assert.equal(odd.counts.bestStreak, 7)
assert.deepEqual(odd.unlocked, {})
assert.equal(odd.worn, null, 'a title that is not earned comes off')

const kept = new Map<string, string>()
let full = false
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error('full')
    kept.set(k, v)
  },
} })
const reader = new StandingReader()
assert.ok(reader.look(), 'the first look')
assert.ok(!reader.look(), 'nothing has changed')
kept.set(DOJO_KEY, JSON.stringify({ flip: { best: 900, medal: 'gold' } }))
kept.set(cityKey('stone'), JSON.stringify([{ kind: 'tower', level: 3 }, { kind: 'moat', level: 1 }]))
kept.set(BASE_KEY, JSON.stringify({ levels: { 'outer-walls': 7 } }))
assert.ok(reader.look())
assert.deepEqual(reader.now.medals, [0, 0, 3])
assert.deepEqual(reader.now.cities.stone.filter(Boolean), [{ kind: 'tower', level: 3 }], 'only what the city would build')
assert.deepEqual([...reader.now.levels].sort(), [1, 1, 1, 1, 7])
kept.set(BASE_KEY, '{damaged')
assert.ok(reader.look())
saveBook(book)
assert.deepEqual(loadBook(), book)
full = true
saveBook(wear(book, 'Duelist'))
assert.equal(loadBook().worn, 'Duelist', 'kept for the visit where the device keeps nothing')
full = false
saveBook(book)
assert.equal(JSON.parse(kept.get(BOOK_KEY)!).worn, null)
assert.equal(loadBook().worn, null)

// ---- seeing fights end ----
const seen: string[] = []
const watch = new FightWatch({ duel: (d) => seen.push(`duel ${JSON.stringify(d)}`), defense: (d) => seen.push(`defense ${JSON.stringify(d)}`) })
const world = { mode: 'menu', phase: 'menu', element: 'water' }
const hooks: Record<string, unknown> = { cityRaid: null, siegeMatch: null }
const ctx = { get mode() { return world.mode }, get phase() { return world.phase }, get element() { return world.element }, hook: (n: string) => hooks[n] } as unknown as FeatureContext
const step = (mode: string, ...phases: string[]): string[] => {
  world.mode = mode
  for (const p of phases) {
    world.phase = p
    for (let i = 0; i < 3; i++) watch.update(ctx)
  }
  return seen.splice(0)
}
hooks.snapshot = { setup: { difficulty: 'master', duel: { rounds: 3, dojo: null } } }
hooks.duelInfo = { active: true, status: 'won', wins: [2, 0] }
const won = `duel ${JSON.stringify({ faction: 'tide', won: true, rounds: 3, lost: 0, master: true })}`
assert.deepEqual(step('duel', 'intro', 'play', 'ending', 'ended'), [won], 'once')
assert.deepEqual(step('duel', 'intro', 'play', 'ended'), [won], 'a rematch in the same mode')
hooks.duelInfo = { active: true, status: 'play', wins: [1, 0] }
assert.deepEqual(step('trial', 'play', 'ended'), [], 'left in the middle')
hooks.duelInfo = { active: true, status: 'won', wins: [2, 0] }
hooks.snapshot = { setup: { duel: { rounds: 3, dojo: 'stand' } } }
assert.deepEqual(step('trial2', 'play', 'ended'), [], 'practice')
hooks.standInfo = { cleared: 9 }
assert.deepEqual(step('stand', 'play', 'ended'), ['defense {"kind":"stand","held":false}'])
hooks.standInfo = { cleared: 10 }
assert.deepEqual(step('stand', 'play', 'ended'), ['defense {"kind":"stand","held":true}'])
hooks.siegeMatch = { o: { player: 'defender' }, result: { winner: 'defender' } }
assert.deepEqual(step('siege', 'play', 'ending', 'ended'), ['defense {"kind":"siege","held":true}'])
hooks.siegeMatch = { o: { player: 'attacker' }, result: { winner: 'attacker' } }
assert.deepEqual(step('siege', 'play', 'ended'), [], 'an attack is no defense')
hooks.siegeMatch = null
assert.deepEqual(step('siege', 'play', 'ended'), [])

const stand = { raid: { over: false, phase: 'wave', felled: 0 }, report: () => ({ gate: 0.9 }) }
hooks.cityInfo = { faction: 'gale' }
hooks.cityRaid = stand
assert.deepEqual(step('city', 'menu'), [])
assert.ok(watch.raiding)
Object.assign(stand.raid, { over: true, phase: 'held', felled: 144 })
assert.deepEqual(step('city', 'menu'), ['defense {"kind":"raid","faction":"gale","held":true,"felled":144,"gate":0.9}'])
assert.ok(!watch.raiding)
hooks.cityRaid = { ...stand, raid: { over: true, phase: 'lost', felled: 3 } }
assert.equal(step('city', 'menu').length, 1, 'the next raid counts anew')

// ---- the toast's place ----
const area = { x: 10, y: 10, w: 370, h: 824 }
const size = { w: 276, h: 60 }
assert.deepEqual(freeSpot(size, area, []), { x: 57, y: 10 })
assert.ok(freeSpot(size, area, [{ x: 0, y: 0, w: 390, h: 100 }])!.y >= 106, 'under a bar')
assert.ok(freeSpot(size, area, [{ x: 0, y: 0, w: 80, h: 844 }])!.x >= 86, 'beside a column')
assert.equal(freeSpot(size, area, [{ x: 0, y: 0, w: 390, h: 844 }]), null)
assert.equal(freeSpot({ w: 400, h: 60 }, area, []), null)

console.log(`achievements-titles: ok (${ACHIEVEMENTS.length} achievements, ${all.length} titles)`)
