// The three save slots (src/features/multi-base-saves): what a slot holds, and that saving, loading, taking back, files and
// a device without room never lose a base. The sheet itself is tried in the built game: the feature's lab/check.cjs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFENSE_KEY } from '../src/bases/defense-async/index.ts'
import { BASE_SLOTS_KEY } from '../src/bases/city-expansion/base-save-slots/index.ts'
import { CAMPAIGN_KEY } from '../src/bases/city-expansion/single-player-campaign/campaignSave.ts'
import { BASES_SAVE_KEY, loadBasesSave, newBasesSave } from '../src/bases/factions/save/index.ts'
import { settlementStore } from '../src/bases/integration/city-details/construction.ts'
import { PROFILE_KEY, loadProfile, saveProfile } from '../src/bases/integration/stage2/profile.ts'
import { heal, mirror } from '../src/bases/integration/stage4/keep.ts'
import { PREVIOUS_KEY, SAVE_KEY } from '../src/bases/save/index.ts'
import type { FactionId } from '../src/bases/core/index.ts'
import { STORE_KEY } from '../src/features/faction-monuments/blessings.ts'
import { KEY as FESTIVAL_KEY } from '../src/features/city-festival-events/rules.ts'
import { RELICS_KEY } from '../src/features/siege-loot-relics/rules.ts'
import {
  BASE_KEYS, FILE, KEPT_KEY, NAME_MAX, SLOTS, SLOTS_KEY, STALE_KEYS, UNDO_KEY,
  baseOf, deleteSlot, exportSlot, fileName, importTo, parseFile, play, putBase, readSlots, readUndo, renameSlot, saveTo, takeBase, tidyName,
} from '../src/features/multi-base-saves/rules.ts'

class Device {
  readonly kept = new Map<string, string>()
  /** letters it has room for */
  room = Infinity
  getItem = (k: string): string | null => this.kept.get(k) ?? null
  removeItem = (k: string): void => void this.kept.delete(k)
  setItem = (k: string, v: string): void => {
    let used = v.length
    for (const [key, text] of this.kept) if (key !== k) used += text.length
    if (used > this.room) throw new Error('QuotaExceededError')
    this.kept.set(k, v)
  }
}

let device: Device
const all = (): Record<string, string> => Object.fromEntries([...device.kept].sort())

/** Begins a base as the game stores one. */
function begin(faction: FactionId, gold: number): void {
  for (const k of [...BASE_KEYS, ...STALE_KEYS]) device.removeItem(k)
  device.setItem(BASES_SAVE_KEY, JSON.stringify({ ...newBasesSave(faction), resources: { gold, essence: 5 } }))
  saveProfile(loadProfile(1000))
}
const gold = (): number => loadProfile(1000).wallet.gold

beforeEach(() => {
  device = new Device()
  vi.stubGlobal('localStorage', device)
})
afterEach(() => vi.unstubAllGlobals())

describe('what a slot holds', () => {
  it("names the entries as their owners do", () => {
    const keys: readonly string[] = BASE_KEYS
    for (const k of [BASES_SAVE_KEY, PROFILE_KEY, DEFENSE_KEY, BASE_SLOTS_KEY, CAMPAIGN_KEY, STORE_KEY, FESTIVAL_KEY, RELICS_KEY]) expect(keys).toContain(k)
    expect(STALE_KEYS).toEqual(expect.arrayContaining([SAVE_KEY, PREVIOUS_KEY]))
    for (const f of ['stone', 'tide', 'flame', 'gale'] as const) settlementStore(f).save()
    for (const k of device.kept.keys()) expect(keys).toContain(k)
  })

  it('leaves out what the player owns whatever base is played', () => {
    begin('tide', 300)
    for (const k of ['eb_shop_v1', 'eb_progression_v1', 'eb_account', 'eb_settings', 'elemental-bases-siege-traps-v1']) device.setItem(k, '{"mine":1}')
    expect(Object.keys(takeBase(device)!).every((k) => (BASE_KEYS as readonly string[]).includes(k))).toBe(true)
    saveTo(device, 0, '', 1)
    play(device, 0, 2)
    expect(device.getItem('eb_progression_v1')).toBe('{"mine":1}')
  })

  it('needs a base', () => {
    expect(takeBase(device)).toBeNull()
    expect(saveTo(device, 0, 'A', 1).ok).toBe(false)
    expect(device.kept.size).toBe(0)
  })
})

describe('the slots', () => {
  it('are three: saved, renamed, saved over, deleted', () => {
    begin('stone', 100)
    expect(SLOTS).toBe(3)
    for (let i = 0; i < 3; i++) expect(saveTo(device, i, `Base ${i}`, 10 + i)).toEqual({ ok: true })
    for (const i of [-1, 3, 0.5]) expect(saveTo(device, i, 'x', 1).ok).toBe(false)
    expect(saveTo(device, 1, 'Other', 1).ok, 'a used slot is not taken unasked').toBe(false)
    expect(renameSlot(device, 1, '  New \n name ')).toEqual({ ok: true })
    expect(renameSlot(device, 1, '  ').ok).toBe(false)
    begin('flame', 700)
    expect(saveTo(device, 1, '', 50, true)).toEqual({ ok: true })
    const { slots } = readSlots(device)
    expect(slots.map((s) => s!.name)).toEqual(['Base 0', 'New name', 'Base 2'])
    expect(slots[1]!.savedAt).toBe(50)
    expect(baseOf(slots[1]!.data)!.faction).toBe('flame')
    expect(deleteSlot(device, 0)).toEqual({ ok: true })
    expect(deleteSlot(device, 0).ok).toBe(false)
    expect(renameSlot(device, 0, 'x').ok).toBe(false)
    expect(readSlots(device).slots.map((s) => !!s)).toEqual([false, true, true])
  })

  it('have names of one line, whole letters and no direction marks', () => {
    expect(tidyName('a\u202Eb\u0000\n c')).toBe('a b c')
    expect([...tidyName('🏯'.repeat(40))]).toHaveLength(NAME_MAX)
    expect(tidyName(7)).toBe('')
  })

  it('that are damaged cost only themselves, and are put aside before anything is written', () => {
    begin('gale', 1)
    saveTo(device, 0, 'Good', 1)
    const v = JSON.parse(device.getItem(SLOTS_KEY)!)
    v.slots[1] = { name: 'Bad', data: { [BASES_SAVE_KEY]: '{broken' } }
    const text = JSON.stringify(v)
    device.setItem(SLOTS_KEY, text)
    expect(readSlots(device)).toMatchObject({ damaged: true, slots: [{ name: 'Good' }, null, null] })
    renameSlot(device, 0, 'Still good')
    expect(device.getItem(KEPT_KEY)).toBe(text)
    device.setItem(SLOTS_KEY, '{cut')
    expect(readSlots(device)).toMatchObject({ damaged: true, slots: [null, null, null] })
  })

  it('of a newer version are not written over', () => {
    begin('gale', 1)
    device.setItem(SLOTS_KEY, '{"version":2,"slots":[]}')
    expect(readSlots(device).newer).toBe(true)
    expect(saveTo(device, 0, 'x', 1).ok).toBe(false)
    expect(device.getItem(SLOTS_KEY)).toBe('{"version":2,"slots":[]}')
  })
})

describe('loading', () => {
  it('plays the other base, and takes it back', () => {
    begin('stone', 100)
    settlementStore('stone').save()
    saveTo(device, 0, 'Rock', 1)
    begin('tide', 900)
    device.setItem(STORE_KEY, 'tide')
    expect(play(device, 0, 5).ok).toBe(true)
    expect([loadBasesSave().faction, gold()]).toEqual(['stone', 100])
    expect(device.getItem(STORE_KEY), 'nothing of the last base is left').toBeNull()
    expect(device.getItem('eb.outpost.1.stone')).not.toBeNull()
    expect(play(device, 'undo', 6).ok).toBe(true)
    expect([loadBasesSave().faction, gold(), device.getItem(STORE_KEY)]).toEqual(['tide', 900, 'tide'])
    play(device, 'undo', 7)
    expect(loadBasesSave().faction, 'and forth again').toBe('stone')
  })

  it("is not undone by the last base's checked copy", () => {
    begin('stone', 100)
    saveTo(device, 0, 'Rock', 1)
    begin('tide', 900)
    expect(mirror()).toBe(true)
    const done = play(device, 0, 5)
    if (!done.ok) throw new Error(done.error)
    // the page is being left: Stage 4 copies, something writes the old base once more, and the feature has the last word
    mirror()
    device.setItem(PROFILE_KEY, '{"old":1}')
    putBase(device, done.data)
    heal()
    expect([loadBasesSave().faction, gold()]).toEqual(['stone', 100])
  })

  it('changes nothing when the slot is empty or there is no room', () => {
    begin('stone', 100)
    saveTo(device, 0, 'Rock', 1)
    begin('tide', 900)
    const was = all()
    expect(play(device, 1, 5).ok).toBe(false)
    expect(play(device, 'undo', 5).ok).toBe(false)
    expect(all()).toEqual(was)
    const used = [...device.kept.values()].reduce((n, t) => n + t.length, 0)
    device.room = used + 10
    expect(play(device, 0, 5).ok).toBe(false)
    expect(saveTo(device, 1, 'x', 5).ok).toBe(false)
    expect(all()).toEqual(was)
  })

  it('puts everything back when the storage refuses half way', () => {
    begin('stone', 100)
    saveTo(device, 0, 'Rock', 1)
    begin('tide', 900)
    const was = all()
    const { setItem } = device
    let left = 2 // (the undo and the first entry)
    device.setItem = (k, v) => {
      if (left-- === 0) throw new Error('refused')
      setItem(k, v)
    }
    expect(play(device, 0, 5).ok).toBe(false)
    expect(all()).toEqual(was)
    expect(readUndo(device)).toBeNull()
    expect(device.getItem(UNDO_KEY)).toBeNull()
  })
})

describe('as a file', () => {
  it('goes out and comes in as the same base', () => {
    begin('flame', 432)
    saveTo(device, 0, 'Ember Hold!', 99)
    const slot = readSlots(device).slots[0]!
    expect(fileName(slot)).toBe('elemental-base-ember-hold.json')
    expect(importTo(device, 0, exportSlot(slot)).ok, 'not over a used slot').toBe(false)
    expect(importTo(device, 2, exportSlot(slot))).toEqual({ ok: true })
    expect(readSlots(device).slots[2]).toEqual(slot)
  })

  it('is refused when it is no base, and nothing foreign is taken from it', () => {
    begin('flame', 1)
    saveTo(device, 0, 'A', 99)
    const good = JSON.parse(exportSlot(readSlots(device).slots[0]!))
    const bad: [string, RegExp][] = [
      ['', /cut short/], [exportSlot(readSlots(device).slots[0]!).slice(0, -9), /cut short/], ['null', /not a saved base/], ['[]', /not a saved base/],
      [JSON.stringify({ ...good, format: 'other' }), /not a saved base/], [JSON.stringify({ ...good, version: 9 }), /newer/],
      [JSON.stringify({ ...good, data: {} }), /no base/], [JSON.stringify({ ...good, data: { [BASES_SAVE_KEY]: '{"faction":"moon"}' } }), /no base/],
      ['x'.repeat(FILE.most + 1), /too big/],
    ]
    const was = all()
    for (const [text, why] of bad) {
      const r = parseFile(text)
      expect('error' in r && r.error).toMatch(why)
      expect(importTo(device, 1, text).ok).toBe(false)
    }
    expect(all()).toEqual(was)
    const r = parseFile(JSON.stringify({ ...good, name: 5, savedAt: 'x', data: { ...good.data, eb_account: '{}', eb_shop_v1: '{"shards":9999}', [PROFILE_KEY]: 7 } }))
    if ('error' in r) throw new Error(r.error)
    expect(r.slot).toMatchObject({ name: 'Flame base', savedAt: 0 })
    expect(Object.keys(r.slot.data)).not.toEqual(expect.arrayContaining(['eb_account']))
    expect(Object.keys(r.slot.data)).not.toEqual(expect.arrayContaining(['eb_shop_v1']))
    expect(r.slot.data[PROFILE_KEY]).toBeUndefined()
  })
})
