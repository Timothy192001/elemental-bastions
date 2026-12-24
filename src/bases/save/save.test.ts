// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/save/save.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../core/index.ts'
import { BASES_SAVE_KEY, STARTER_OUTFIT, chooseFaction, loadBasesSave } from '../factions/save/index.ts'
import { newHubState, settle } from '../hub/index.ts'
import { queueTraining, newTrainingGround } from '../training/index.ts'
import {
  BACKUP_PREFIX,
  GAME_SAVE_VERSION,
  KEPT_KEY,
  PREVIOUS_KEY,
  SAVE_KEY,
  encodeBackup,
  exportBackup,
  hubStateOf,
  importBackup,
  loadSave,
  migrateSave,
  newSave,
  normalizeSave,
  readBackup,
  resetSave,
  updateSave,
  withHubState,
  writeSave,
  type GameSave,
} from './index.ts'

const store = new Map<string, string>()
/** Which keys the device refuses to write; null = no storage at all. */
let refuses: ((key: string) => boolean) | null = () => false
const open = (): ((key: string) => boolean) => {
  if (!refuses) throw new Error('blocked')
  return refuses
}
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem(k: string): string | null {
      open()
      return store.get(k) ?? null
    },
    setItem(k: string, v: string): void {
      if (open()(k)) throw new Error('full')
      store.set(k, v)
    },
    removeItem(k: string): void {
      open()
      store.delete(k)
    },
  },
})
const stored = (key = SAVE_KEY): string => store.get(key) ?? ''

const troops = (n: number) => {
  const row = { 1: n, 2: 0, 3: 1 }
  return { vanguard: { ...row }, ranged: { ...row }, shieldbearer: { ...row }, breacher: { ...row } }
}

/** A save with something in every field. */
function played(): GameSave {
  const s = newSave('tide')
  const q = queueTraining(newTrainingGround('tide', 40), 'tide-guard', { gold: 500, essence: 50 })
  assert.ok(q.ok)
  if (q.ok) s.army.camps.tide = { ...q.ground, troops: { 'tide-caller': 3 }, progress: 4.5 }
  s.hero = {
    level: 12, outfit: 'tide-robe-2', xp: 340, insight: 90, spent: 7, streak: 3,
    heat: { duel: { value: 2.5, at: 1000 }, training: { value: 0, at: 0 }, siege: { value: 1, at: 2000 } },
  }
  s.base = { level: 4, workshop: 3, buildings: { 'outer-walls': 5, 'citadel-vault': 6 } }
  s.currencies = { gold: 0, essence: 1200, shards: 45 }
  s.army.campsAt = 1_700_000_000_000
  s.army.roster = {
    capacity: 30, troops: troops(4), fallen: troops(0), reinforceProgress: 12.5,
    lastSiege: { deployed: troops(5), survivors: troops(4), fallen: troops(1) },
  }
  s.skills = { tide: { points: 2, unlocked: ['tide-hero-1', 'tide-hero-2'] }, gale: { points: 5, unlocked: [] } }
  s.cosmetics.owned = ['tide-dye-1']
  s.cosmetics.claimed = ['first-duel-win']
  s.cosmetics.worn.tide = { outfit: 'tide-dye-1' }
  s.trophies = { rating: 840, lossStreak: 1 }
  s.more = { defense: { plan: ['left', 2, null], note: 'Zoë 山 🌊' } }
  return s
}

// First launch: a starter save, nothing written by looking.
assert.deepEqual(loadSave(), { save: newSave(), state: 'new', savedAt: 0 })
assert.equal(store.size, 0)
const mine = newSave()
mine.currencies.gold = 0
mine.cosmetics.worn.stone.trail = 'x'
assert.equal(newSave().currencies.gold, 250, 'two fresh saves share nothing')
assert.deepEqual(newSave().cosmetics.worn.stone, {})

// Everything comes back as it was stored, and is not shared with what was handed in.
assert.deepEqual(normalizeSave(played()), played())
assert.equal(writeSave(played(), 5000), true)
assert.deepEqual(loadSave(), { save: played(), state: 'ok', savedAt: 5000 })

// ---- old saves migrate ----

// Version 1, exactly as `factions/save` stores it.
const v1 = '{"version":1,"faction":"flame","hero":{"level":7,"outfit":"flame-robe-2"},"base":{"level":3},"resources":{"gold":0,"essence":80}}'
const fromV1 = newSave('flame')
fromV1.hero.level = 7
fromV1.hero.outfit = 'flame-robe-2'
fromV1.base.level = 3
fromV1.currencies = { gold: 0, essence: 80, shards: 0 }
resetSave()
store.set(BASES_SAVE_KEY, v1)
assert.deepEqual(loadSave(), { save: fromV1, state: 'migrated', savedAt: 0 })
assert.equal(loadSave().save.version, GAME_SAVE_VERSION)
assert.equal(stored(BASES_SAVE_KEY), v1, 'looking changes nothing')
assert.deepEqual(updateSave((s) => void (s.currencies.gold += 10)).currencies, { gold: 10, essence: 80, shards: 0 })
assert.equal(loadSave().state, 'ok')
assert.deepEqual(normalizeSave(JSON.parse(v1)), fromV1)
const { version: _, ...unversioned } = JSON.parse(v1)
assert.deepEqual(normalizeSave(unversioned), fromV1, 'no version counts as the first')

// Every step runs once, in order.
const steps = {
  1: (r: Record<string, unknown>) => ({ ...r, trail: `${String(r.trail)}1` }),
  2: (r: Record<string, unknown>) => ({ ...r, trail: `${String(r.trail)}2` }),
}
assert.deepEqual(migrateSave({ version: 1, trail: '' }, steps, 3), { version: 3, trail: '12' })
assert.deepEqual(migrateSave({ version: 2, trail: '' }, steps, 3), { version: 3, trail: '2' })

// ---- beside the small save the Faction Picker writes ----

assert.deepEqual(loadBasesSave().resources, { gold: 10, essence: 80 }, 'the small save keeps up')
chooseFaction('gale')
assert.equal(loadSave().save.faction, 'gale', 'a new pick is taken over')
assert.equal(loadSave().save.hero.level, 7, 'and costs nothing else')
updateSave((s) => ({ ...s, faction: 'stone' }))
assert.equal(loadSave().save.faction, 'stone', 'a pick made here holds too')
assert.equal(loadBasesSave().faction, 'stone')
store.delete(BASES_SAVE_KEY)
assert.equal(loadSave().save.faction, 'stone', 'the small save gone: nothing is lost')
store.set(BASES_SAVE_KEY, '{"faction":"sto')
assert.equal(loadSave().save.faction, 'stone')

// ---- corrupt saves recover ----

const twoSaves = (): void => {
  resetSave()
  writeSave(played(), 1000)
  updateSave((s) => void (s.currencies.gold = 777))
}
twoSaves()
const good = stored()
const half = good.slice(0, good.length / 2)
const flipped = good.replace('"gold":777', '"gold":977')
assert.notEqual(flipped, good)
for (const bad of [half, flipped, '', 'undefined', 'null', '{}', '[]', '7', `${good}x`]) {
  twoSaves()
  store.set(SAVE_KEY, bad)
  assert.deepEqual(loadSave(), { save: played(), state: 'recovered', savedAt: 1000 }, `the one before: ${bad.slice(0, 20)}`)
  // playing on heals it: the damaged text is put aside and never becomes the one before
  const before = stored(PREVIOUS_KEY)
  updateSave((s) => void (s.currencies.gold = 5))
  assert.equal(loadSave().state, 'ok')
  assert.deepEqual(loadSave().save, { ...played(), currencies: { ...played().currencies, gold: 5 } })
  assert.equal(stored(PREVIOUS_KEY), before)
  if (bad) assert.equal(stored(KEPT_KEY), bad)
}

// The save gone but the one before still there.
twoSaves()
store.delete(SAVE_KEY)
assert.equal(loadSave().state, 'recovered')
assert.deepEqual(loadSave().save, played())

// No whole save left: a damaged one that still reads is better than none.
twoSaves()
store.set(SAVE_KEY, flipped)
store.set(PREVIOUS_KEY, half)
assert.equal(loadSave().state, 'recovered')
assert.equal(loadSave().save.currencies.gold, 977)
assert.equal(loadSave().save.trophies.rating, 840)

// Nothing left but the small save: faction, levels and purse.
store.set(SAVE_KEY, half)
assert.equal(loadSave().state, 'recovered')
assert.equal(loadSave().save.faction, 'tide')
assert.equal(loadSave().save.hero.level, 12)
assert.equal(loadSave().save.currencies.gold, 777)

// Nothing at all: a fresh start that can be saved over.
store.set(BASES_SAVE_KEY, '???')
assert.deepEqual(loadSave(), { save: newSave(), state: 'recovered', savedAt: 0 })
assert.equal(writeSave(newSave('stone')), true)
assert.equal(loadSave().state, 'ok')

// Bad fields do not cost the others.
const broken = normalizeSave({
  ...played(),
  faction: 'toString',
  hero: { level: -4, outfit: '<b>', xp: 'lots', heat: 7 },
  base: { level: 2.9, workshop: null, buildings: { 'outer-walls': 1e400, '<i>': 3, blacksmith: '9', gate: 4 } },
  currencies: { gold: Number.NaN, essence: -5, shards: 3.7 },
  items: { nonsense: { tier: 2 } },
  army: {
    camps: {
      stone: 'x',
      tide: {
        cap: 40,
        troops: { 'tide-guard': 2, 'flame-guard': 9, dragon: 1 },
        queue: [{ id: 3, soldier: 'tide-guard' }, { id: 3, soldier: 'tide-caller', paid: { gold: 60 } }, { soldier: 'dragon' }, null],
        progress: 1e9,
      },
    },
    roster: { capacity: 12, troops: { ranged: { 1: 3, 2: 'x' } }, lastSiege: 4 },
  },
  skills: { tide: { points: '3', unlocked: ['a', 'a', 7, '<x>'] }, moon: {} },
  cosmetics: { owned: 'all', worn: { tide: { outfit: 5, trail: 'mist' } } },
  trophies: [],
})
assert.ok(broken)
if (broken) {
  assert.equal(broken.faction, null)
  assert.deepEqual([broken.hero.level, broken.hero.outfit, broken.hero.xp], [1, STARTER_OUTFIT, 0])
  assert.deepEqual(broken.base, { level: 2, workshop: 1, buildings: { 'outer-walls': 1, blacksmith: 1, gate: 4 } })
  assert.deepEqual(broken.currencies, { gold: 250, essence: 0, shards: 3 })
  assert.deepEqual(broken.items, {})
  assert.deepEqual(broken.army.camps, {
    tide: {
      faction: 'tide', cap: 40, troops: { 'tide-guard': 2 }, progress: 16, nextId: 5,
      queue: [
        { id: 3, soldier: 'tide-guard', paid: { gold: 0, essence: 0 } },
        { id: 4, soldier: 'tide-caller', paid: { gold: 60, essence: 0 } },
      ],
    },
  })
  assert.equal(broken.army.roster?.troops.ranged[1], 3)
  assert.equal(broken.army.roster?.troops.ranged[2], 0)
  assert.equal(broken.army.roster?.lastSiege, null)
  assert.deepEqual(broken.skills, { tide: { points: 0, unlocked: ['a'] } })
  assert.deepEqual(broken.cosmetics.worn.tide, { trail: 'mist' })
  assert.deepEqual(broken.trophies, { rating: 0, lossStreak: 0 })
  assert.deepEqual(broken.more, played().more)
  assert.deepEqual(normalizeSave(broken), broken, 'made safe once is made safe for good')
}

// A bug in the game cannot wipe a good save: no save at all is refused, a broken number keeps the stored one.
resetSave()
writeSave(played())
for (const nothing of [null, undefined, 'x', []]) assert.equal(writeSave(nothing as unknown as GameSave), false)
updateSave((s) => {
  s.currencies.essence = Number.NaN
  s.hero.level = Infinity
  s.more.loop = s.more
})
assert.equal(loadSave().save.currencies.essence, 1200)
assert.equal(loadSave().save.hero.level, 12)
assert.deepEqual(loadSave().save.more, played().more)

// A newer build's save is played with what this one knows, and put aside before it is written over.
resetSave()
const newer = encodeBackup({ ...played(), version: 99 })
writeSave(played())
const { checkOf } = await import('./seal.ts')
const body = stored().slice(stored().indexOf('.') + 1).replace(/"version":2/, '"version":99')
const newerText = `${checkOf(body)}.${body}`
store.set(SAVE_KEY, newerText)
assert.deepEqual(loadSave().save, played())
updateSave((s) => void (s.currencies.gold = 1))
assert.equal(stored(KEPT_KEY), newerText)
assert.equal(loadSave().save.currencies.gold, 1)

// ---- storage that refuses ----

resetSave()
writeSave(played())
refuses = null
assert.equal(writeSave({ ...played(), faction: 'flame' }), false)
assert.equal(loadSave().save.faction, 'flame', 'holds for this visit')
assert.equal(loadSave().save.trophies.rating, 840)
refuses = () => false
updateSave(() => {})
assert.equal(loadSave().save.faction, 'flame', 'and is stored once storage is back')
assert.ok(stored().includes('"faction":"flame"'))

// Too full for a second copy: the save itself still goes in.
resetSave()
writeSave(played())
refuses = (k) => k === PREVIOUS_KEY || k === KEPT_KEY
assert.equal(writeSave({ ...played(), faction: 'gale' }), true)
assert.equal(loadSave().save.faction, 'gale')

// Room only once the unreadable text is gone.
refuses = (k) => k === SAVE_KEY && store.has(KEPT_KEY)
store.set(KEPT_KEY, 'old rubble')
assert.equal(writeSave({ ...played(), faction: 'stone' }), true)
assert.equal(store.has(KEPT_KEY), false)
refuses = () => false

// ---- backup codes ----

resetSave()
writeSave(played())
const code = exportBackup(9000)
assert.match(code, /^EBS1-[\w.-]+$/)
assert.deepEqual(readBackup(code), { save: played(), savedAt: 9000 })
resetSave()
writeSave(newSave('stone'))
const wrapped = `  ${code.replace(/(.{60})/g, '$1\n ')} \n`
assert.deepEqual(importBackup(wrapped), { save: played(), savedAt: 9000 })
assert.deepEqual(loadSave().save, played())
assert.equal(loadSave().state, 'ok')
assert.equal(loadBasesSave().faction, 'tide')
store.delete(SAVE_KEY)
assert.equal(loadSave().save.hero.level, 1, 'what was there before is the one before')

// A code that is no good says why and changes nothing.
updateSave(() => played())
const kept = stored()
const at = Math.floor(code.length / 2)
const typo = code.slice(0, at) + (code[at] === 'A' ? 'B' : 'A') + code.slice(at + 1)
const says = (text: string, why: RegExp): void => {
  const r = importBackup(text)
  assert.match('error' in r ? r.error : 'no error', why)
  assert.equal(stored(), kept)
}
says('', /not an Elemental Bases/)
says('EB1-abc.0000', /not an Elemental Bases/)
says(BACKUP_PREFIX, /typo or is cut short/)
says(code.slice(0, -9), /typo or is cut short/)
says(typo, /typo or is cut short/)
says(newer, /newer version/)
says(encodeBackup(newSave()), /no player/)
says(encodeBackup(null as unknown as GameSave), /no player/)
says(`${BACKUP_PREFIX}${checkOf('%%%')}.%%%`, /could not be read/)
says('E'.repeat(1_000_001), /too long/)
// a backup made by version 1 of the save still goes in
const oldCode = readBackup(encodeBackup(JSON.parse(v1) as GameSave))
assert.deepEqual('save' in oldCode ? oldCode.save : null, fromV1)

// ---- the building screens ----

const hub = hubStateOf(played(), 5)
assert.equal(hub.at, 1_700_000_000_000)
assert.deepEqual(withHubState(played(), hub), played(), 'there and back')
assert.deepEqual(hubStateOf(newSave('tide'), 5), newHubState({ gold: 250, essence: 50 }, 5), 'a new base is the hub\'s own')
resetSave()
writeSave(played())
updateSave((s) => withHubState(s, settle(hubStateOf(s, 0), hub.at + 60_000)))
const camp = loadSave().save.army.camps.tide
assert.equal(camp?.troops['tide-guard'], 1, 'time away trained the soldier in the queue')
assert.equal(camp?.queue.length, 0)
assert.equal(loadSave().save.currencies.shards, 45)

// All four factions hold.
for (const f of FACTION_IDS) {
  resetSave()
  chooseFaction(f)
  assert.equal(loadSave().save.faction, f)
}
resetSave()
assert.equal(loadSave().state, 'new')

console.log('bases full save: ok')
