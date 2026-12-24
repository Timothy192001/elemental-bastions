// The player's bases: up to eight named cities on this device, one of them in use. The rules are pure and never change
// what they are given; only loadBaseSlots and changeBaseSlots touch storage. Tests in base-save-slots.test.ts.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import {
  FACTION_CITY_BLUEPRINTS, duplicateBlueprintWithOverrides, type CityBlueprint,
} from '../../city-details/district-composer/index.ts'
import { cityProblem, parseCity, readCity, type CityExtras } from './cityCode.ts'

export const BASE_SLOTS_KEY = 'elemental-bases-city-slots-v1'
/** Where the stored text goes, as it was, before a save that had unreadable bases in it is written over. */
export const BASE_SLOTS_BACKUP_KEY = `${BASE_SLOTS_KEY}-backup`
export const BASE_SLOTS_VERSION = 1
export const MAX_BASES = 8
export const NAME_MAX = 24

export interface BaseSlot {
  /** `base-<n>`: never used again after the base is deleted. */
  id: string
  /** The plan, with the base's name and faction in it. */
  city: CityBlueprint
  extras: CityExtras
}

export interface BaseSlots {
  version: number
  /** The base in use; always one of `bases`, which is never empty. */
  active: string
  /** The number the next base gets. */
  next: number
  bases: readonly BaseSlot[]
}

/** `id`: the base the change was about (the new one, for a copy). */
export type SlotChange = { ok: true; slots: BaseSlots; id: string } | { ok: false; error: string }

const fail = (error: string): SlotChange => ({ ok: false, error })
const FULL = `All ${MAX_BASES} places are taken. Delete a base first`
const GONE = 'That base is no longer there'

/** A name as it is kept: one line, no invisible characters, at most NAME_MAX; '' if nothing is left. */
export function tidyBaseName(name: string): string {
  const line = name.replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]/gu, '').trim()
  return [...line].slice(0, NAME_MAX).join('').trim()
}

/** `name`, or with the first number after it that no base has. */
function freeName(bases: readonly BaseSlot[], name: string): string {
  const taken = new Set(bases.map((b) => b.city.name))
  if (!taken.has(name)) return name
  const stem = name.replace(/ \d+$/, '')
  for (let n = 2; ; n++) {
    const end = ` ${n}`
    const tried = [...stem].slice(0, NAME_MAX - end.length).join('').trimEnd() + end
    if (!taken.has(tried)) return tried
  }
}

function add(s: BaseSlots, city: CityBlueprint, extras: CityExtras): SlotChange {
  if (s.bases.length >= MAX_BASES) return fail(FULL)
  const id = `base-${s.next}`
  const name = freeName(s.bases, tidyBaseName(city.name) || `${FACTION_NAMES[city.faction]} base`)
  const slot: BaseSlot = { id, city: duplicateBlueprintWithOverrides(city, { id, name }), extras: structuredClone(extras) }
  return { ok: true, id, slots: { ...s, next: s.next + 1, bases: [...s.bases, slot] } }
}

/** Runs `change` on one base and puts what it gives in its place. */
function edit(s: BaseSlots, id: string, change: (b: BaseSlot) => BaseSlot | string): SlotChange {
  const old = s.bases.find((b) => b.id === id)
  if (!old) return fail(GONE)
  const now = change(old)
  if (typeof now === 'string') return fail(now)
  return { ok: true, id, slots: { ...s, bases: s.bases.map((b) => (b === old ? now : b)) } }
}

/** One base: the faction's own city. */
export function newBaseSlots(faction: FactionId = 'stone'): BaseSlots {
  const id = 'base-1'
  const city = duplicateBlueprintWithOverrides(FACTION_CITY_BLUEPRINTS[faction], { id })
  return { version: BASE_SLOTS_VERSION, active: id, next: 2, bases: [{ id, city, extras: {} }] }
}

export function activeBase(s: BaseSlots): BaseSlot {
  return s.bases.find((b) => b.id === s.active) ?? s.bases[0]
}

/** A new base from the faction's own city. */
export function createBase(s: BaseSlots, faction: FactionId): SlotChange {
  return add(s, FACTION_CITY_BLUEPRINTS[faction], {})
}

export function duplicateBase(s: BaseSlots, id: string): SlotChange {
  const from = s.bases.find((b) => b.id === id)
  return from ? add(s, from.city, from.extras) : fail(GONE)
}

/** A new base from pasted text. */
export function importBase(s: BaseSlots, text: string): SlotChange {
  if (s.bases.length >= MAX_BASES) return fail(FULL)
  const got = parseCity(text)
  return 'error' in got ? fail(got.error) : add(s, got.city, got.extras)
}

export function renameBase(s: BaseSlots, id: string, name: string): SlotChange {
  const tidy = tidyBaseName(name)
  if (!tidy) return fail('Give the base a name')
  return edit(s, id, (b) => ({ ...b, city: { ...b.city, name: tidy } }))
}

/** The same plan, built and dressed by another faction. */
export function setBaseFaction(s: BaseSlots, id: string, faction: FactionId): SlotChange {
  return edit(s, id, (b) => {
    const city = { ...b.city, faction }
    return cityProblem(city) ?? { ...b, city }
  })
}

/** Keep a changed plan (and what other modules hold for it). The base keeps its id. */
export function saveBaseCity(s: BaseSlots, id: string, city: CityBlueprint, extras?: CityExtras): SlotChange {
  return edit(s, id, (b) => {
    try {
      const read = readCity({ ...city, id, name: tidyBaseName(city.name) || b.city.name }, extras ?? b.extras)
      return cityProblem(read.city) ?? { id, ...read }
    } catch (e) {
      return e instanceof Error ? e.message : 'This city cannot be kept'
    }
  })
}

export function useBase(s: BaseSlots, id: string): SlotChange {
  return s.bases.some((b) => b.id === id) ? { ok: true, id, slots: { ...s, active: id } } : fail(GONE)
}

/** The last base stays. If the one in use goes, the one beside it is used; `id` is the base in use afterwards. */
export function deleteBase(s: BaseSlots, id: string): SlotChange {
  const at = s.bases.findIndex((b) => b.id === id)
  if (at < 0) return fail(GONE)
  if (s.bases.length === 1) return fail('This is your only base')
  const bases = s.bases.filter((b) => b.id !== id)
  const active = s.active === id ? bases[Math.min(at, bases.length - 1)].id : s.active
  return { ok: true, id: active, slots: { ...s, active, bases } }
}

/** A stored value made safe. `whole` is false if a base in it could not be read; null if nothing could. */
export function normalizeBaseSlots(value: unknown): { slots: BaseSlots; whole: boolean } | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.bases)) return null
  const bases: BaseSlot[] = []
  for (const item of raw.bases.slice(0, MAX_BASES) as unknown[]) {
    try {
      const { id, city, extras } = item as BaseSlot
      if (!/^base-\d{1,9}$/.test(id) || bases.some((b) => b.id === id)) continue
      const read = readCity(city, extras)
      const name = tidyBaseName(read.city.name) || `${FACTION_NAMES[read.city.faction]} base`
      bases.push({ id, city: { ...read.city, id, name }, extras: read.extras })
    } catch {
      /* this one is lost; the others are not */
    }
  }
  if (bases.length === 0) return null
  const last = Math.max(...bases.map((b) => Number(b.id.slice(5))))
  const next = typeof raw.next === 'number' && Number.isSafeInteger(raw.next) ? raw.next : 0
  const active = bases.find((b) => b.id === raw.active) ?? bases[0]
  return {
    slots: { version: BASE_SLOTS_VERSION, active: active.id, next: Math.max(next, last + 1), bases },
    whole: bases.length === raw.bases.length,
  }
}

interface Stored {
  slots: BaseSlots
  /** The text found, if it has something in it that `slots` does not. */
  damaged: string | null
  newer: boolean
}

function read(): Stored {
  let text: string | null = null
  try {
    text = localStorage.getItem(BASE_SLOTS_KEY)
  } catch {
    /* no storage */
  }
  if (!text) return { slots: newBaseSlots(loadBasesSave().faction ?? 'stone'), damaged: null, newer: false }
  let value: unknown = null
  try {
    value = JSON.parse(text)
  } catch {
    /* not JSON */
  }
  const got = normalizeBaseSlots(value)
  const version = (value as { version?: unknown } | null)?.version
  return {
    slots: got?.slots ?? newBaseSlots(loadBasesSave().faction ?? 'stone'),
    damaged: got?.whole ? null : text,
    newer: typeof version === 'number' && version > BASE_SLOTS_VERSION,
  }
}

/** The bases on this device; on a first visit one, of the player's faction. Never throws and never writes. */
export function loadBaseSlots(): BaseSlots {
  return read().slots
}

/** Reads what is stored now (another tab may have changed it), changes it and stores it. If the device will not take
 *  it, nothing has changed and the answer says so. */
export function changeBaseSlots(change: (slots: BaseSlots) => SlotChange): SlotChange {
  const { slots, damaged, newer } = read()
  if (newer) return fail('Your bases were saved by a newer version of the game. Reload the page to get it')
  const done = change(slots)
  if (!done.ok) return done
  try {
    if (damaged) localStorage.setItem(BASE_SLOTS_BACKUP_KEY, damaged)
    localStorage.setItem(BASE_SLOTS_KEY, JSON.stringify(done.slots))
    return done
  } catch {
    return fail('This device would not save it. Its storage may be full or turned off')
  }
}
