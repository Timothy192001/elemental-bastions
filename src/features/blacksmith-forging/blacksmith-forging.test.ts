// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/blacksmith-forging/blacksmith-forging.test.ts
import assert from 'node:assert/strict'
import {
  BASE_SLOTS_KEY, changeBaseSlots, createBase, deleteBase, duplicateBase, exportCity, importBase, loadBaseSlots, useBase,
} from '../../bases/city-expansion/base-save-slots/index.ts'
import { FACTION_IDS, makeRng } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import { normalizeProfile, type Profile } from '../../bases/integration/stage2/profile.ts'
import { heroEdge } from '../../bases/integration/stage2/rules.ts'
import { carried, layEdge, temperBonus, temperedEdge } from './edge.ts'
import { note, outcome } from './panel.ts'
import {
  BLOWS, ForgeRun, MOST_LEVELS, PACE, PIECE_KINDS, TAPS, gradeOf, levelNow, markOf, pieceOf, quality, readTempers, statsOf, worked, type Mark,
} from './rules.ts'
import { TEMPER_KEY, keepWork, loadTempers } from './store.ts'

const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`)
const all = (m: Mark): Mark[] => Array.from({ length: TAPS }, () => m)

// ---- pieces ----
for (const f of FACTION_IDS) for (const kind of PIECE_KINDS) {
  const b = pieceOf(f, kind)
  assert.equal(b.faction, f)
  assert.ok(statsOf(b).length > 0, `${b.id} can be tempered for something`)
  assert.ok(!(statsOf(b) as string[]).includes('endurance'), 'no bar that no fight reads')
}
assert.equal(statsOf(pieceOf('flame', 'weapon'))[0], 'power')

// ---- marks and grades ----
const band = { at: 0.5, half: 0.1 }
assert.deepEqual([0.5, 0.535, 0.58, 0.42, 0.65, 0.7, 0].map((v) => markOf(v, band)), ['perfect', 'perfect', 'good', 'good', 'rough', 'miss', 'miss'])
near(quality(all('perfect')), 1, 'all perfect')
near(quality(all('miss')), 0, 'all missed')
near(quality([]), 0, 'nothing done')
assert.equal(gradeOf(quality(all('perfect'))), 'flawless')
assert.equal(gradeOf(quality(all('good'))), 'sound')
assert.equal(gradeOf(quality(all('rough'))), 'flawed')
assert.equal(gradeOf(quality(['miss', ...all('perfect').slice(1)])), 'sound', 'one burnt start is not the end')

// ---- what a run does to a temper ----
assert.deepEqual(worked(undefined, 'power', 'sound', 3), { stat: 'power', level: 1 })
assert.deepEqual(worked(undefined, 'power', 'flawless', 3), { stat: 'power', level: 2 })
assert.deepEqual(worked(undefined, 'power', 'flawless', 1), { stat: 'power', level: 1 }, 'never past the tier')
assert.equal(worked(undefined, 'power', 'flawless', 0), undefined, 'not made')
const t2 = { stat: 'power', level: 2 } as const
assert.equal(worked(t2, 'power', 'flawed', 5), t2)
assert.equal(worked(t2, 'power', 'sound', 2), t2, 'full')
assert.deepEqual(worked(t2, 'health', 'sound', 2), { stat: 'health', level: 2 }, 'moves over')
assert.deepEqual(worked({ stat: 'power', level: 5 }, 'power', 'flawless', 5), { stat: 'power', level: 5 })
assert.equal(levelNow({ stat: 'power', level: 5 }, 2), 2)

// ---- stored values ----
const id = pieceOf('stone', 'weapon').id
assert.deepEqual(readTempers({ [id]: { stat: 'power', level: 99 }, nonsense: { stat: 'power', level: 1 }, 'tide-hero-armor': { stat: 'health', level: 1 } }), { [id]: { stat: 'power', level: MOST_LEVELS } })
for (const bad of [null, 3, [], { [id]: null }, { [id]: { stat: 'endurance', level: 2 } }, { [id]: { stat: 'recovery', level: 2 } }, { [id]: { stat: 'power', level: 0 } }, { [id]: { stat: 'power', level: NaN } }, { [id]: { stat: 'power', level: '3' } }])
  assert.deepEqual(readTempers(bad), {}, JSON.stringify(bad))

// ---- the run: somebody who taps on time, at any frame rate and level ----
function play(level: number, seed: number, dt: number, off = 0): { run: ForgeRun; time: number } {
  const run = new ForgeRun(level, makeRng(seed))
  let time = 0
  while (!run.over && time < 90) {
    run.step(dt)
    time += dt
    assert.ok(run.value >= 0 && run.value <= 1 && run.glow >= 0 && run.glow <= 1)
    if (run.rest <= 0 && Math.abs(run.value - run.band.at) <= run.band.half * off + dt) run.tap()
  }
  return { run, time }
}
for (let level = 0; level < MOST_LEVELS; level++) for (const hz of [30, 60, 120]) for (let seed = 1; seed <= 25; seed++) {
  const { run, time } = play(level, seed, 1 / hz)
  assert.equal(run.marks.length, TAPS, 'seven taps')
  assert.ok(time < 20, `quick: ${time} s`)
  assert.ok(run.band.at - run.band.half > 0 && run.band.at + run.band.half < 1, 'the band is on the gauge')
  assert.notEqual(gradeOf(quality(run.marks)), 'flawed', `level ${level} at ${hz} Hz can be done: ${run.marks}`)
  if (hz === 120) assert.equal(gradeOf(quality(run.marks)), 'flawless')
}
// the good band is never open for less than a person can aim at (a tenth of a second and more)
const top = MOST_LEVELS - 1
for (const k of ['heat', 'strike'] as const) {
  const p = PACE[k]
  assert.ok(2 * (p.half - p.tighter * top) * (p.time - p.faster * top) > 0.13, k)
}
const q = PACE.quench
assert.ok((q.time - q.faster * top) * Math.log((q.to + q.half - q.tighter * top) / (q.to - q.half + q.tighter * top)) > 0.13, 'quench')

// nobody taps: it burns, the blows are lost one by one, it goes cold, and it ends
const idle = new ForgeRun(0, makeRng(1))
let spent = 0
for (; !idle.over && spent < 90; spent += 1 / 60) idle.step(1 / 60)
assert.deepEqual(idle.marks, all('miss'))
assert.ok(spent < 45, `${spent}`)
assert.equal(idle.tap(), null)
assert.equal(idle.step(1), null)
// two taps at once are one, and a new blow has another place
const run = new ForgeRun(0, makeRng(5))
run.step(1)
assert.ok(run.tap())
assert.equal(run.tap(), null, 'a pause after each')
assert.equal(run.marks.length, 1)
run.step(PACE.turn + 0.01)
assert.equal(run.phase, 'strike')
for (let i = 1; i < BLOWS; i++) {
  const was = run.band.at
  run.tap()
  run.step(PACE.pause + 0.001)
  assert.equal(run.phase, 'strike')
  assert.ok(Math.abs(run.band.at - was) > PACE.strike.apart - 1e-9, 'the next blow falls elsewhere')
}
run.tap()
run.step(PACE.turn + 0.01)
assert.equal(run.phase as string, 'quench')

// ---- save slots ----
const store = new Map<string, string>()
let full = false
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem(k: string, v: string) {
      if (full) throw new Error('full')
      store.set(k, v)
    },
    removeItem: (k: string) => void store.delete(k),
  },
})
const first = loadTempers()
assert.deepEqual(first.tempers, {})
assert.deepEqual(keepWork(first.slot, id, 'power', 'flawed', 3), { temper: undefined, error: null })
assert.equal(store.has(BASE_SLOTS_KEY), false, 'nothing gained, nothing written')
assert.deepEqual(keepWork(first.slot, id, 'power', 'sound', 3), { temper: { stat: 'power', level: 1 }, error: null })
assert.deepEqual(loadTempers().tempers, { [id]: { stat: 'power', level: 1 } })
// another module's things in the same slot stay
const raw = JSON.parse(store.get(BASE_SLOTS_KEY)!)
raw.bases[0].extras.other = { kept: true }
store.set(BASE_SLOTS_KEY, JSON.stringify(raw))
keepWork(first.slot, id, 'power', 'sound', 3)
assert.deepEqual(loadBaseSlots().bases[0].extras.other, { kept: true })
// each slot its own
const made = changeBaseSlots((s) => createBase(s, 'tide'))
assert.ok(made.ok)
if (made.ok) changeBaseSlots((s) => useBase(s, made.id))
assert.deepEqual(loadTempers().tempers, {}, 'a new base starts anew')
keepWork(loadTempers().slot, id, 'defense', 'sound', 3)
changeBaseSlots((s) => useBase(s, first.slot))
assert.deepEqual(loadTempers().tempers, { [id]: { stat: 'power', level: 2 } })
// copied and deleted with it
const copy = changeBaseSlots((s) => duplicateBase(s, first.slot))
assert.ok(copy.ok)
if (copy.ok) {
  assert.deepEqual(copy.slots.bases.at(-1)!.extras[TEMPER_KEY], { [id]: { stat: 'power', level: 2 } })
  changeBaseSlots((s) => deleteBase(s, copy.id))
  assert.match(keepWork(copy.id, id, 'power', 'sound', 3).error!, /no longer there/)
}
// a stranger's code cannot bring more than there is
const b0 = loadBaseSlots().bases[0]
const got = importBase(loadBaseSlots(), exportCity(b0.city, { [TEMPER_KEY]: { [id]: { stat: 'power', level: 900 } } }))
assert.ok(got.ok)
if (got.ok) assert.equal(readTempers(got.slots.bases.at(-1)!.extras[TEMPER_KEY])[id].level, MOST_LEVELS)
full = true
const lost = keepWork(first.slot, id, 'power', 'sound', 3)
full = false
assert.ok(lost.error)
assert.deepEqual(lost.temper, { stat: 'power', level: 2 }, 'what is told is what is kept')

// ---- in a fight ----
const profile = (tier: number, more: Partial<Profile> = {}): Profile => ({
  ...normalizeProfile({ items: { [id]: { tier, design: 'even' }, 'stone-hero-bracers': { tier, design: 'even' } }, loadouts: { stone: { weapon: id } } }, loadBasesSave(), 1), ...more,
})
const p3 = profile(3)
assert.ok(carried(p3, 'stone', 'weapon'))
const tempers = { [id]: { stat: 'power', level: 3 }, 'stone-hero-bracers': { stat: 'recovery', level: 2 } } as const
const own = heroEdge(p3, 'stone')
const edge = temperedEdge(own, p3, 'stone', tempers)
near(edge.dealt - own.dealt, 0.03, 'three percent more damage')
near(edge.heal - own.heal, 0.02, 'two percent faster recovery')
assert.deepEqual([edge.health, edge.taken, edge.speed, edge.locked], [own.health, own.taken, own.speed, own.locked])
assert.ok(temperedEdge(own, p3, 'stone', { [id]: { stat: 'defense', level: 3 } }).taken < own.taken, 'defense takes less')
assert.equal(temperBonus(profile(1), 'stone', tempers).power, 1, 'no more than the tier')
assert.equal(temperBonus(profile(3, { loadouts: {} }), 'stone', tempers).power, 0, 'a weapon left at home')
assert.equal(temperBonus(profile(3, { items: {} }), 'stone', tempers).recovery, 0, 'a piece that is not made')
assert.deepEqual(temperedEdge(own, p3, 'stone', {}), own)
// with everything at its best the gear stays inside its limit
for (const f of FACTION_IDS) {
  const items = Object.fromEntries(['hero-weapon', 'hero-bracers', 'hero-armor', 'gadget-strike', 'gadget-ward'].map((s) => [`${f}-${s}`, { tier: 5, design: 'edge' }]))
  const p = normalizeProfile({ items, loadouts: { [f]: { weapon: `${f}-hero-weapon`, gadget1: `${f}-gadget-strike`, gadget2: `${f}-gadget-ward` } } }, loadBasesSave(), 1)
  const e = temperedEdge(heroEdge(p, f), p, f, { [`${f}-hero-weapon`]: { stat: 'power', level: 5 } })
  assert.ok(e.dealt <= 1.15 + 1e-9, `${f}: ${e.dealt}`)
}

// the getter on stage2: worked out once a fight, off again cleanly, also under somebody else's
let fight: typeof own | null = null
let asked = 0
const stage = { get edge() { return fight } }
const off = layEdge(stage, (e) => (asked++, { ...e, dealt: 9 }))
assert.equal(stage.edge, null)
fight = own
assert.equal(stage.edge?.dealt, 9)
assert.equal(stage.edge, stage.edge)
assert.equal(asked, 1)
fight = { ...own }
assert.equal(stage.edge?.dealt, 9)
assert.equal(asked, 2)
const mine = Object.getOwnPropertyDescriptor(stage, 'edge')!
Object.defineProperty(stage, 'edge', { configurable: true, get: () => mine.get!.call(stage) })
off()
assert.equal(stage.edge, fight, 'passes on')

// ---- words ----
assert.match(note(undefined, 'power', 0, false), /Blacksmith first/)
assert.match(note(t2, 'power', 2, true), /Upgrade the piece/)
assert.match(note(t2, 'defense', 3, true), /from Power to Defense/)
assert.match(note(t2, 'power', 3, false), /does not carry/)
assert.equal(outcome('Maul', undefined, { stat: 'power', level: 1 }, 3, 'sound'), 'Maul: +1% Power')
assert.equal(outcome('Maul', t2, { stat: 'defense', level: 3 }, 3, 'sound'), 'Maul: +2% Power → +3% Defense')
assert.match(outcome('Maul', t2, t2, 2, 'flawless'), /already/)
assert.match(outcome('Maul', t2, t2, 5, 'flawed'), /as it was/)

console.log('blacksmith-forging: all checks passed')
