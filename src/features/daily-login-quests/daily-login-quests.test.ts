// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/daily-login-quests/daily-login-quests.test.ts
import assert from 'node:assert/strict'
import { joinPurse } from '../../progression/purse.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { readProgression } from '../../progression/store.ts'
import { CATALOG } from '../../shop/catalog.ts'
import { readShop, wear } from '../../shop/store.ts'
import type { FeatureContext } from '../types.ts'
import {
  FULL_DAY, NO_LOOK_LEFT, PAY, QUEST_IDS, STAMPS, STATIONS, finish, firstFree, forgedOn, nextLook, normalizeBook, questText, stationOf, turnTo, untilMidnight, type Book,
} from './rules.ts'
import { BOOK_KEY, complete, loadBook, unworn } from './store.ts'
import { QuestWatch, RESULTS } from './watch.ts'

const kept = new Map<string, string>()
let full = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('full')
      kept.set(k, v)
    },
  },
})
joinPurse()

const DAY = '2026-12-24'
const book = (o: Partial<Book> = {}): Book => ({ v: 1, day: DAY, done: [], stamps: 0, look: null, ...o })

// ---- the day ----
const month = Array.from({ length: 31 }, (_, i) => stationOf(`2026-12-${String(i + 1).padStart(2, '0')}`).name)
assert.ok(month.every((s, i) => !i || s !== month[i - 1]), 'never the same station two days running')
assert.equal(new Set(month).size, STATIONS.length, 'each has its turn')
assert.equal(stationOf('').name, STATIONS[0].name, 'nonsense still names one')
for (const id of QUEST_IDS) assert.ok(questText(id, DAY).name && questText(id, DAY).how)
for (const f of FACTION_IDS) {
  const labels = planCityDetails(f).points.map((p) => p.label)
  for (const s of STATIONS) assert.ok(labels.includes(s.label), `${f} has the ${s.name}`)
}
assert.equal(untilMidnight(new Date(2026, 11, 24, 18, 30)), '5 h 30 min')
assert.equal(untilMidnight(new Date(2026, 11, 24, 23, 59, 50)), '1 min')

// ---- the book ----
assert.deepEqual(normalizeBook('junk'), book({ day: '' }))
assert.deepEqual(normalizeBook({ day: 'x', done: ['wave', 'nothing', 'wave'], stamps: 99, look: 'no-such' }), book({ day: '', done: ['wave'], stamps: STAMPS - 1 }))
const some = book({ done: ['forge'], stamps: 2 })
assert.equal(turnTo(some, DAY), some)
assert.deepEqual(turnTo(some, '2026-12-25'), book({ day: '2026-12-25', stamps: 2 }), 'a new day keeps the stamps')
assert.deepEqual(turnTo(some, '2027-02-01').stamps, 2, 'and so does a long pause')
assert.equal(turnTo(some, '2026-12-23'), some, 'a clock set back deals nothing again')
assert.deepEqual(turnTo(some, '2025-12-23').done, [], 'a clock that was far ahead does not lock the quests')

// ---- pay ----
assert.equal(finish(some, 'forge', 'tide', []), null, 'once a day')
let b = book({ stamps: STAMPS - 1 })
let coins = 0
QUEST_IDS.forEach((id, i) => {
  const r = finish(b, id, 'tide', [])!
  b = r.book
  coins += r.reward.coins
  assert.equal(r.reward.full, i === QUEST_IDS.length - 1)
  assert.equal(r.reward.look?.id ?? null, r.reward.full ? 'tide-moon' : null)
})
assert.equal(coins, QUEST_IDS.reduce((n, q) => n + PAY[q], FULL_DAY))
assert.equal(b.stamps, 0)
assert.equal(finish(book({ done: ['station', 'forge', 'medal'], stamps: 1 }), 'wave', 'tide', [])!.book.stamps, 2)
const sold = CATALOG.filter((i) => i.money === 'coins').map((i) => i.id)
const last = finish(book({ done: ['station', 'forge', 'medal'], stamps: STAMPS - 1 }), 'wave', 'tide', sold)!
assert.equal(last.reward.look, null)
assert.equal(last.reward.coins, PAY.wave + FULL_DAY + NO_LOOK_LEFT)
for (const [f, id] of [['flame', 'flame-cinder'], ['tide', 'tide-moon'], ['stone', 'stone-moss'], ['gale', 'gale-storm']] as const) assert.equal(nextLook(f, [])!.id, id)
assert.ok(nextLook('tide', sold.filter((i) => i !== 'gale-lark'))!.id === 'gale-lark', 'then the other factions')

// ---- on the device ----
const now = new Date(2026, 11, 24, 12)
kept.set(BOOK_KEY, JSON.stringify(book({ stamps: STAMPS - 1 })))
for (const id of QUEST_IDS) complete(id, 'tide', now)
assert.equal(complete('wave', 'tide', now), null)
assert.equal(readProgression().coins, coins, 'the look itself costs nothing')
assert.ok(readShop().owned.includes('tide-moon'))
assert.equal(readShop().worn.water.outfit, undefined, 'given, not put on')
assert.equal(unworn(loadBook(now))?.id, 'tide-moon')
wear('tide-moon')
assert.equal(unworn(loadBook(now)), null)
kept.set(BOOK_KEY, JSON.stringify(book({ stamps: STAMPS - 1, done: ['station', 'forge', 'medal'] })))
complete('wave', 'tide', now)
assert.equal(readShop().owned.length, 2)
assert.equal(readShop().worn.water.outfit, 'tide-moon', 'what is worn stays on')
const next = new Date(2026, 11, 25, 12)
full = true
assert.ok(complete('station', 'tide', next))
assert.equal(complete('station', 'tide', next), null, 'a device that keeps nothing still pays once')
full = false

// ---- forging ----
assert.equal(forgedOn(null), 0)
assert.equal(forgedOn('{'), 0)
assert.equal(forgedOn('{"items":{"a":{"tier":2},"b":null},"gear":{"c":3}}'), 5)

// ---- watching ----
const page: Record<string, unknown> = {}
let made = 3
const hooks: Record<string, unknown> = {}
const at = { mode: 'menu', phase: 'menu' }
const ctx = { get mode() { return at.mode }, get phase() { return at.phase }, hook: (n: string) => hooks[n] ?? null } as unknown as FeatureContext
const watch = new QuestWatch((s) => page[s] ?? null, () => made)
const look = () => watch.look(ctx, DAY)
assert.deepEqual(look(), [])
at.mode = 'city'
const city = { ready: true, failed: '', prompt: null as string | null, defense: null as unknown }
hooks.cityInfo = city
made = 5 // (another save was put in while nobody was in the base)
assert.deepEqual(look(), [])
city.prompt = STATIONS.find((s) => s !== stationOf(DAY))!.label
assert.deepEqual(look(), [], 'another station is not the day\'s')
city.prompt = stationOf(DAY).label
assert.deepEqual(look(), ['station'])
city.prompt = null
made = 6
assert.deepEqual(look(), ['forge'])
assert.deepEqual(look(), [])
page[RESULTS.temper] = {}
assert.deepEqual(look(), ['forge'], 'a temper counts')
assert.deepEqual(look(), [], 'but the same one only once')
page[RESULTS.medal] = {}
assert.deepEqual(look(), ['medal'])
assert.deepEqual(look(), [])
const raid = { phase: 'muster', wave: 0 }
city.defense = {}
hooks.cityRaid = { raid }
assert.deepEqual(look(), [])
Object.assign(raid, { phase: 'wave', wave: 1 })
assert.deepEqual(look(), [])
raid.phase = 'lost'
assert.deepEqual(look(), [], 'lost in the first wave')
raid.phase = 'rest'
assert.deepEqual(look(), ['wave'])
at.mode = 'stand'
at.phase = 'play'
const stand = { cleared: 0 }
hooks.standInfo = stand
assert.deepEqual(look(), [])
stand.cleared = 1
assert.deepEqual(look(), ['wave'])
at.phase = 'intro'
assert.deepEqual(look(), [])

// ---- room on the page ----
const area = { x: 10, y: 6, w: 370, h: 800 }
const spots = [{ x: 126, y: 72 }, { x: 10, y: 200 }]
assert.deepEqual(firstFree(76, 44, spots, area, [{ x: 10, y: 72, w: 108, h: 44 }]), spots[0])
assert.deepEqual(firstFree(76, 44, spots, area, [{ x: 164, y: 66, w: 339, h: 62 }]), spots[1])
assert.equal(firstFree(76, 44, spots, { ...area, h: 60 }, []), null, 'never off the page')

console.log('daily-login-quests: ok')
