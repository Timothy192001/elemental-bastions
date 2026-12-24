// The base slots' rules, their storage and the shared text. In node: `localStorage` is a stand-in.
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import {
  CITY_BLUEPRINTS, FACTION_CITY_BLUEPRINTS, planCity, validateBlueprint, type CityBlueprint,
} from '../../city-details/district-composer/index.ts'
import {
  BASE_SLOTS_BACKUP_KEY, BASE_SLOTS_KEY, MAX_BASES, NAME_MAX, activeBase, changeBaseSlots, createBase, deleteBase,
  duplicateBase, importBase, loadBaseSlots, newBaseSlots, normalizeBaseSlots, renameBase, saveBaseCity,
  setBaseFaction, tidyBaseName, useBase, type BaseSlots, type SlotChange,
} from './baseSlotStore.ts'
import { CITY_LIMITS_IN, cityProblem, exportCity, parseCity } from './cityCode.ts'

const kept = new Map<string, string>()
let storageFull = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (storageFull) throw new Error('QuotaExceededError')
      kept.set(k, v)
    },
  },
})

const ok = (r: SlotChange): BaseSlots => {
  assert.ok(r.ok, r.ok ? '' : r.error)
  return (r as { slots: BaseSlots }).slots
}
const error = (r: SlotChange | ReturnType<typeof parseCity>): string => {
  assert.ok('error' in r, 'should have been refused')
  return (r as { error: string }).error
}
const names = (s: BaseSlots): string => s.bases.map((b) => b.city.name).join(', ')
const json = (v: unknown): unknown => JSON.parse(JSON.stringify(v))

// ---- places, names, copies
{
  let s = newBaseSlots('tide')
  const first = JSON.stringify(s)
  assert.equal(activeBase(s).city.faction, 'tide')
  assert.equal(error(deleteBase(s, 'base-1')), 'This is your only base')

  s = ok(duplicateBase(s, 'base-1'))
  s = ok(duplicateBase(s, 'base-2'))
  assert.equal(names(s), 'Rillmarch, Rillmarch 2, Rillmarch 3')
  assert.equal(s.active, 'base-1', 'a copy is not moved into')
  assert.equal(JSON.stringify(newBaseSlots('tide')), first, 'nothing was changed in place')

  // a copy is a copy
  s = ok(renameBase(s, 'base-2', '  Pearl \n Harbour  '))
  const pearl = s.bases[1].city
  const moved: CityBlueprint = { ...pearl, seed: 99, districts: pearl.districts.filter((d) => d.id !== 'residential') }
  s = ok(saveBaseCity(s, 'base-2', moved, { banners: { cloth: 3 } }))
  assert.equal(names(s), 'Rillmarch, Pearl Harbour, Rillmarch 3')
  assert.equal(s.bases[1].city.districts.length, s.bases[0].city.districts.length - 1)
  assert.equal(s.bases[0].city.seed, FACTION_CITY_BLUEPRINTS.tide.seed)
  s = ok(duplicateBase(s, 'base-2'))
  assert.deepEqual(s.bases[3].extras, { banners: { cloth: 3 } })
  assert.ok(s.bases[3].extras.banners !== s.bases[1].extras.banners, 'the copy shares nothing')
  assert.equal(s.bases[3].city.id, 'base-4')

  for (const f of FACTION_IDS) s = ok(createBase(s, f))
  assert.equal(s.bases.length, MAX_BASES)
  assert.match(error(createBase(s, 'gale')), /All 8 places are taken/)
  assert.match(error(duplicateBase(s, 'base-1')), /All 8 places are taken/)
  assert.match(error(importBase(s, exportCity(FACTION_CITY_BLUEPRINTS.gale))), /All 8 places are taken/)

  // deleting: the one beside it is used, and its number is never given again
  s = ok(useBase(s, 'base-8'))
  s = ok(deleteBase(s, 'base-8'))
  assert.equal(s.active, 'base-7')
  s = ok(deleteBase(s, 'base-1'))
  assert.equal(s.active, 'base-7', 'deleting another base moves nobody')
  s = ok(createBase(s, 'flame'))
  assert.equal(s.bases.at(-1)?.id, 'base-9')
  for (const r of [useBase(s, 'base-1'), renameBase(s, 'base-1', 'x'), duplicateBase(s, 'base-1'), deleteBase(s, 'base-1')]) {
    assert.match(error(r), /no longer there/)
  }
}

{
  assert.equal(tidyBaseName('\u202E\u0007 a\u200B  b '), 'a b')
  assert.equal([...tidyBaseName('🏯'.repeat(60))].length, NAME_MAX)
  assert.match(error(renameBase(newBaseSlots(), 'base-1', ' \u200B ')), /name/)
  let s = ok(renameBase(newBaseSlots(), 'base-1', 'x'.repeat(NAME_MAX)))
  for (let i = 0; i < 7; i++) s = ok(duplicateBase(s, 'base-1'))
  assert.equal(new Set(s.bases.map((b) => b.city.name)).size, MAX_BASES, 'long names still get their own number')
  assert.ok(s.bases.every((b) => b.city.name.length <= NAME_MAX))
}

// ---- every city under every faction: the plan stays, the theme changes, it can be built
for (const city of CITY_BLUEPRINTS) {
  let s = ok(saveBaseCity(newBaseSlots(), 'base-1', city))
  for (const f of FACTION_IDS) {
    s = ok(setBaseFaction(s, 'base-1', f))
    const now = s.bases[0].city
    assert.equal(now.faction, f)
    assert.equal(now.name, city.name)
    assert.deepEqual(json(now.districts), json(city.districts))
    assert.deepEqual(validateBlueprint(now), [])
    assert.equal(planCity(now).theme.signature, planCity(FACTION_CITY_BLUEPRINTS[f]).theme.signature)
  }
}
{
  // a plan that only fits its own faction says so and stays as it was
  const s = newBaseSlots('stone')
  const city: CityBlueprint = { ...s.bases[0].city, factionOverrides: { flame: { districts: { market: { x: 28 } } } } }
  const own = ok(saveBaseCity(s, 'base-1', city))
  assert.match(error(setBaseFaction(own, 'base-1', 'flame')), /market overlaps/)
}

// ---- text there and back
for (const city of CITY_BLUEPRINTS) {
  const extras = { 'build-edit-mode': [{ kind: 'house', x: 4 }] }
  const got = parseCity(`\n ${exportCity({ ...city, origin: { x: 5, y: 1, z: 2, yaw: 1 } }, extras)} \n`)
  assert.ok(!('error' in got), 'error' in got ? got.error : '')
  if ('error' in got) continue
  assert.deepEqual(got.city, { ...city, id: 'shared-city', origin: { x: 0, y: 0, z: 0, yaw: 0 } })
  assert.deepEqual(got.extras, extras)
  assert.ok(!('error' in parseCity(JSON.stringify(city))), 'a bare blueprint is read too')
  const s = ok(importBase(newBaseSlots('stone'), exportCity(city, extras)))
  assert.equal(s.bases[1].id, 'base-2')
  assert.equal(s.bases[1].city.id, 'base-2')
  assert.deepEqual(planCity({ ...s.bases[1].city, id: city.id, name: city.name }).props, planCity(city).props)
}

// ---- text that is no good
{
  type Loose = Record<string, any>
  const spoil = (change: (c: Loose) => void): string => {
    const c = json(FACTION_CITY_BLUEPRINTS.stone) as Loose
    change(c)
    return JSON.stringify(c)
  }
  const bad: [string, RegExp][] = [
    ['', /Paste a city first/],
    ['hello', /not a whole city/],
    [exportCity(FACTION_CITY_BLUEPRINTS.stone).slice(0, -40), /not a whole city/],
    ['[]', /not a whole city/],
    ['{"format":"other"}', /something else/],
    ['{"format":"elemental-bastions-city","version":2}', /another version/],
    ['{"a":1}', /cannot|can read/],
    [' '.repeat(3) + 'x'.repeat(CITY_LIMITS_IN.text + 1), /too long/],
    [spoil((c) => { c.faction = 'constructor' }), /faction is not one/],
    [spoil((c) => { c.districts[0].plots[0].kind = 'toString' }), /kind is not one/],
    [spoil((c) => { c.districts[1].plots[0].width = null }), /width is not a number/],
    [spoil((c) => { c.seed = 1.5 }), /whole number/],
    [spoil((c) => { delete c.roads }), /roads is missing/],
    [spoil((c) => { c.ground.halfWidth = 1e9 }), /from 1 to 150/],
    [spoil((c) => { c.districts[1].x = 0 }), /does not fit together: .*overlaps/],
    [spoil((c) => { c.districts[0].plots[1].id = 'court' }), /two plots/],
    [spoil((c) => { c.districts[0].props = Array.from({ length: 24 }, () => ({ kind: 'crate', count: 400, place: 'scatter' })) }), /more than 500/],
    [spoil((c) => { for (const r of c.roads) r.lanternEvery = 0.001 }), /more than 500/],
    [spoil((c) => { c.factionOverrides.stone = { districts: { nowhere: { x: 1 } } } }), /No district "nowhere"/],
    [spoil((c) => { c.factionOverrides.stone = { districts: { plaza: { props: [{ kind: 'crate', count: 500, place: 'edge' }] } } } }), /more than 500/],
    [`{"format":"elemental-bastions-city","version":1,"city":${JSON.stringify(FACTION_CITY_BLUEPRINTS.tide)},"extras":{"a":${'['.repeat(5000)}${']'.repeat(5000)}}}`, /Too much/],
  ]
  for (const [text, why] of bad) {
    const t0 = performance.now()
    assert.match(error(parseCity(text)), why)
    assert.ok(performance.now() - t0 < 1000, `refused quickly: ${why}`)
  }
  // what the game does not know is left behind, whatever it is called
  const odd = parseCity(spoil((c) => { c.html = '<img>'; c.districts[0].evil = 1; c.name = '<b>\u202E' }).replace('{', '{"__proto__":{"x":1},'))
  assert.ok(!('error' in odd))
  if (!('error' in odd)) {
    assert.ok(!('html' in odd.city) && !('evil' in odd.city.districts[0]) && !('x' in odd.city))
  }
  for (const c of CITY_BLUEPRINTS) assert.equal(cityProblem(c), null)
}

// ---- storage
{
  const other: Record<string, string> = { 'elemental-bases-save-v1': '{"version":1,"faction":"gale"}' }
  for (const [k, v] of Object.entries(other)) kept.set(k, v)
  assert.equal(activeBase(loadBaseSlots()).city.faction, 'gale', 'the first base is of the player\'s faction')
  assert.ok(!kept.has(BASE_SLOTS_KEY), 'looking stores nothing')

  ok(changeBaseSlots((s) => createBase(s, 'flame')))
  ok(changeBaseSlots((s) => useBase(s, 'base-2')))
  assert.equal(activeBase(loadBaseSlots()).city.name, 'Cinderlock')
  assert.equal(names(loadBaseSlots()), 'Kitemoor, Cinderlock')

  const before = kept.get(BASE_SLOTS_KEY)
  storageFull = true
  assert.match(error(changeBaseSlots((s) => deleteBase(s, 'base-2'))), /would not save/)
  storageFull = false
  assert.equal(kept.get(BASE_SLOTS_KEY), before)
  assert.match(error(changeBaseSlots((s) => deleteBase(s, 'base-7'))), /no longer/)
  assert.equal(kept.get(BASE_SLOTS_KEY), before)

  // one spoilt base does not take the others with it, and is put aside before anything is written over it
  const raw = JSON.parse(before ?? '') as { version: number; bases: { city: unknown }[] }
  raw.bases[1].city = { schema: 1 }
  const spoilt = JSON.stringify(raw)
  kept.set(BASE_SLOTS_KEY, spoilt)
  assert.equal(names(loadBaseSlots()), 'Kitemoor')
  assert.equal(loadBaseSlots().active, 'base-1')
  ok(changeBaseSlots((s) => duplicateBase(s, 'base-1')))
  assert.equal(kept.get(BASE_SLOTS_BACKUP_KEY), spoilt)
  assert.equal(names(loadBaseSlots()), 'Kitemoor, Kitemoor 2')
  assert.equal(loadBaseSlots().bases[1].id, 'base-3')

  for (const junk of ['nonsense', '[]', '{}', 'null', '{"bases":[]}', '{"bases":[null,1]}']) {
    kept.set(BASE_SLOTS_KEY, junk)
    assert.equal(names(loadBaseSlots()), 'Kitemoor')
  }
  assert.equal(normalizeBaseSlots({ bases: [] }), null)

  // a newer game's save is not touched
  const newer = JSON.stringify({ ...raw, version: 2 })
  kept.set(BASE_SLOTS_KEY, newer)
  assert.match(error(changeBaseSlots((s) => createBase(s, 'tide'))), /newer version/)
  assert.equal(kept.get(BASE_SLOTS_KEY), newer)

  for (const [k, v] of Object.entries(other)) assert.equal(kept.get(k), v, `${k} is somebody else's`)
}

console.log('base-save-slots: ok')
