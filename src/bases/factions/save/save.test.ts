// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/factions/save/save.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, SAVE_VERSION } from '../../core/index.ts'
import {
  BASES_SAVE_KEY,
  STARTER_OUTFIT,
  chooseFaction,
  loadBasesSave,
  migrateBasesSave,
  needsFactionChoice,
  newBasesSave,
  normalizeBasesSave,
  writeBasesSave,
} from './index.ts'

const store = new Map<string, string>()
let blocked = false
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem(k: string): string | null {
      if (blocked) throw new Error('blocked')
      return store.get(k) ?? null
    },
    setItem(k: string, v: string): void {
      if (blocked) throw new Error('blocked')
      store.set(k, v)
    },
  },
})

const starter = {
  version: 1,
  faction: null,
  hero: { level: 1, outfit: STARTER_OUTFIT },
  base: { level: 1 },
  resources: { gold: 250, essence: 50 },
}

// First launch: the starter profile, the picker is due, and looking writes nothing.
store.set('eb_account', 'the account')
assert.equal(BASES_SAVE_KEY, 'elemental-bases-save-v1')
assert.deepEqual(loadBasesSave(), starter)
assert.equal(needsFactionChoice(), true)
assert.equal(store.has(BASES_SAVE_KEY), false)

// Two fresh profiles share nothing.
const a = newBasesSave()
a.resources.gold = 0
a.hero.level = 9
assert.deepEqual(newBasesSave(), starter)

// Every faction can be chosen, and is still chosen after a reload.
for (const f of FACTION_IDS) {
  store.delete(BASES_SAVE_KEY)
  assert.deepEqual(chooseFaction(f), { ...starter, faction: f })
  assert.deepEqual(loadBasesSave(), { ...starter, faction: f })
  assert.equal(needsFactionChoice(), false)
}

// Save and reload, spent down to nothing included; choosing again keeps the rest.
const played = {
  version: 1,
  faction: 'tide' as const,
  hero: { level: 7, outfit: 'tide-robe-2' },
  base: { level: 3 },
  resources: { gold: 0, essence: 1200 },
}
assert.equal(writeBasesSave(played), true)
assert.deepEqual(loadBasesSave(), played)
assert.equal(JSON.parse(store.get(BASES_SAVE_KEY) ?? '').version, SAVE_VERSION)
assert.deepEqual(chooseFaction('gale'), { ...played, faction: 'gale' })
assert.deepEqual(loadBasesSave(), { ...played, faction: 'gale' })

// Corrupt or foreign text: a fresh start, no throw, and it can be saved over.
for (const bad of ['{"faction":"sto', 'undefined', '', 'null', '7', '"stone"', '[]', '{}']) {
  store.set(BASES_SAVE_KEY, bad)
  assert.deepEqual(loadBasesSave(), starter, bad)
  assert.equal(needsFactionChoice(), true, bad)
}
chooseFaction('stone')
assert.equal(needsFactionChoice(), false)

// One bad field does not cost the others.
assert.deepEqual(
  normalizeBasesSave({
    faction: 'flame',
    hero: { level: -4, outfit: '<b>' },
    base: 'x',
    resources: { gold: 90.7, essence: 'lots' },
    extra: 1,
  }),
  { ...starter, faction: 'flame', resources: { gold: 90, essence: 50 } },
)
assert.equal(normalizeBasesSave({ ...played, faction: 'toString' })?.faction, null)

// A save from a newer build keeps what this one knows.
assert.deepEqual(normalizeBasesSave({ ...played, version: 99, pets: [] }), played)

// Migration runs each step once, in order, from the save's own version.
const steps = {
  1: (r: Record<string, unknown>) => ({ ...r, trail: `${String(r.trail)}1` }),
  2: (r: Record<string, unknown>) => ({ ...r, trail: `${String(r.trail)}2` }),
}
assert.deepEqual(migrateBasesSave({ version: 1, trail: '' }, steps, 3), { version: 3, trail: '12' })
assert.deepEqual(migrateBasesSave({ version: 2, trail: '' }, steps, 3), { version: 3, trail: '2' })
assert.deepEqual(migrateBasesSave({ trail: '' }, steps, 3), { version: 3, trail: '12' })
assert.deepEqual(migrateBasesSave({ version: 3, trail: '' }, steps, 3), { version: 3, trail: '' })

// Storage blocked: the choice still holds for this visit, and is stored once storage is back.
store.delete(BASES_SAVE_KEY)
blocked = true
assert.equal(needsFactionChoice(), true)
assert.equal(writeBasesSave({ ...played, faction: 'flame' }), false)
assert.equal(loadBasesSave().faction, 'flame')
assert.equal(needsFactionChoice(), false)
blocked = false
assert.equal(writeBasesSave(loadBasesSave()), true)
assert.deepEqual(loadBasesSave(), { ...played, faction: 'flame' })

// The player account was never touched.
assert.equal(store.get('eb_account'), 'the account')

console.log('bases save: ok')
