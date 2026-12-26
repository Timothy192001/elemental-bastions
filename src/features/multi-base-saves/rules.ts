// What a save slot holds and how it is kept, taken along and put back. No page here, and storage only as it is handed in.
//
// A slot is a copy of the storage entries that make up one base, as they are. Whoever reads an entry makes it safe field
// by field already, so a copy is as safe as what stood there. What the player owns whatever base is played stays out:
// Coins and Shards and what they bought (traps on the road, shop looks), the account, titles, quests, settings.
import { FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import { BASES_SAVE_KEY, normalizeBasesSave, type BasesSave } from '../../bases/factions/save/index.ts'

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The entries of one base. */
export const BASE_KEYS = [
  BASES_SAVE_KEY, // faction, and a copy of purse and levels
  'elemental-bases-progress-v1', // purse, buildings, hero, skills, army, gear
  'elemental-bases-defense-v1', // the defense while away
  'eb.outpost.1.stone', 'eb.outpost.1.tide', 'eb.outpost.1.flame', 'eb.outpost.1.gale', // what was built, per faction
  'elemental-bases-city-slots-v1', // its decorations
  'elemental-bases-cannons-v1', // wall cannons, bought with the base's gold
  'elemental-bases-campaign-v1', 'eb_siege_campaign_v1', 'eb_campaign_rank_v1',
  'eb_siege_relics_v1',
  'elemental-bases-blessing-v1',
  'elemental-bases-festival-v1',
] as const
export type BaseKey = (typeof BASE_KEYS)[number]
export type BaseData = Partial<Record<BaseKey, string>>

/** What would tell of the base before: the checked copy (Stage 4 makes it anew; left alone, it would "repair" the base
 *  just loaded with the last one) and the report of a fight that was another base's. */
export const STALE_KEYS = ['elemental-bases-save-v2', 'elemental-bases-save-v2-previous', 'eb_loop_report_v1'] as const

export const SLOTS = 3
export const SLOTS_KEY = 'elemental-bases-save-slots-v1'
/** The base that was played before the last load. */
export const UNDO_KEY = `${SLOTS_KEY}-undo`
/** Slots that could not be read, put aside before they were written over. */
export const KEPT_KEY = `${SLOTS_KEY}-kept`
const VERSION = 1
export const NAME_MAX = 24

export const FILE = { format: 'elemental-bases-slot', version: 1, most: 1_000_000 } as const

export interface Slot {
  readonly name: string
  /** ms */
  readonly savedAt: number
  readonly data: BaseData
}
export type Slots = readonly (Slot | null)[]
export type Done = { ok: true } | { ok: false; error: string }

const no = (error: string): { ok: false; error: string } => ({ ok: false, error })
const NEWER = 'These saves are from a newer version of the game. Load the page again to update it.'
const NO_ROOM = 'This device has no room for it. Nothing has changed.'
const GONE = 'That slot is empty now.'

type Raw = Record<string, unknown>
const record = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null)

/** One line, no control or direction marks, at most NAME_MAX letters; '' if nothing is left. */
export function tidyName(v: unknown): string {
  if (typeof v !== 'string') return ''
  const line = v.slice(0, 400).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()
  return [...line].slice(0, NAME_MAX).join('').trim()
}

/** What the base in these entries is; null if there is none. */
export function baseOf(data: BaseData): (BasesSave & { faction: FactionId }) | null {
  try {
    const save = normalizeBasesSave(JSON.parse(data[BASES_SAVE_KEY] ?? 'null'))
    return save?.faction ? { ...save, faction: save.faction } : null
  } catch {
    return null
  }
}

/** Any value as a slot: known entries only, and a base in them. */
export function readSlot(value: unknown): Slot | null {
  const v = record(value)
  const from = record(v?.data)
  if (!v || !from) return null
  const data: BaseData = {}
  for (const k of BASE_KEYS) {
    const text = Object.hasOwn(from, k) ? from[k] : undefined
    if (typeof text === 'string') data[k] = text
  }
  const base = baseOf(data)
  if (!base) return null
  const at = v.savedAt
  return {
    name: tidyName(v.name) || defaultName(base.faction),
    savedAt: typeof at === 'number' && at > 0 && at < 8.64e15 ? at : 0,
    data,
  }
}

export const defaultName = (f: FactionId): string => `${FACTION_NAMES[f]} base`

// ---- the slots on the device ----

function get(store: Store, key: string): string | null {
  try {
    return store.getItem(key)
  } catch {
    return null
  }
}

/** `damaged`: something stored there could not be read. `newer`: a later build's, not to be written over. */
export function readSlots(store: Store): { slots: Slots; damaged: boolean; newer: boolean } {
  const text = get(store, SLOTS_KEY)
  const none = Array<null>(SLOTS).fill(null)
  if (text === null) return { slots: none, damaged: false, newer: false }
  let v: Raw | null = null
  try {
    v = record(JSON.parse(text))
  } catch {
    // (damaged, as below)
  }
  if (typeof v?.version === 'number' && v.version > VERSION) return { slots: none, damaged: false, newer: true }
  const all = v?.slots
  if (!Array.isArray(all)) return { slots: none, damaged: true, newer: false }
  const slots = none.map((_, i) => readSlot(all[i]))
  return { slots, damaged: slots.some((s, i) => !s && (all[i] ?? null) !== null), newer: false }
}

/** Changes the slots as they are stored now, so that two tabs do not undo each other. */
function change(store: Store, by: (slots: (Slot | null)[]) => Done): Done {
  const was = readSlots(store)
  if (was.newer) return no(NEWER)
  const slots = [...was.slots]
  const done = by(slots)
  if (!done.ok) return done
  try {
    if (was.damaged) store.setItem(KEPT_KEY, get(store, SLOTS_KEY) ?? '')
    store.setItem(SLOTS_KEY, JSON.stringify({ version: VERSION, slots }))
    return done
  } catch {
    return no(NO_ROOM)
  }
}

const held = (i: number): boolean => Number.isInteger(i) && i >= 0 && i < SLOTS

/** The base being played; null before a faction is chosen. */
export function takeBase(store: Store): BaseData | null {
  const data: BaseData = {}
  for (const k of BASE_KEYS) {
    const text = get(store, k)
    if (text !== null) data[k] = text
  }
  return baseOf(data) ? data : null
}

/** Copies the base being played into a slot. `over`: the slot may be a used one, and then keeps its name if none is given. */
export function saveTo(store: Store, i: number, name: string, now: number, over = false): Done {
  const data = takeBase(store)
  if (!data) return no('There is no base to save yet.')
  return change(store, (slots) => {
    if (!held(i)) return no(GONE)
    const was = slots[i]
    if (was && !over) return no('That slot is in use.')
    slots[i] = { name: tidyName(name) || was?.name || defaultName(baseOf(data)!.faction), savedAt: now, data }
    return { ok: true }
  })
}

export function renameSlot(store: Store, i: number, name: string): Done {
  const tidy = tidyName(name)
  if (!tidy) return no('Give it a name first.')
  return change(store, (slots) => {
    const was = slots[i]
    if (!was) return no(GONE)
    slots[i] = { ...was, name: tidy }
    return { ok: true }
  })
}

export function deleteSlot(store: Store, i: number): Done {
  return change(store, (slots) => {
    if (!slots[i]) return no(GONE)
    slots[i] = null
    return { ok: true }
  })
}

// ---- playing another one ----

/** Puts a base in place of the one on the device: all of it or, if the storage refuses, none of it (false). */
export function putBase(store: Store, data: BaseData): boolean {
  const all = [...BASE_KEYS, ...STALE_KEYS]
  const lay = (to: (k: (typeof all)[number]) => string | null | undefined): void => {
    // (what goes first makes room for what comes)
    for (const k of all) store.removeItem(k)
    for (const k of all) {
      const text = to(k)
      if (typeof text === 'string') store.setItem(k, text)
    }
  }
  const was = new Map(all.map((k) => [k, get(store, k)]))
  try {
    lay((k) => (data as Record<string, string | undefined>)[k])
    return true
  } catch {
    try {
      lay((k) => was.get(k))
    } catch {
      // (the storage is gone altogether)
    }
    return false
  }
}

export const readUndo = (store: Store): Slot | null => {
  try {
    return readSlot(JSON.parse(get(store, UNDO_KEY) ?? 'null'))
  } catch {
    return null
  }
}

export type Loaded = { ok: true; data: BaseData } | { ok: false; error: string }

/** Plays the base in a slot, or ('undo') the one from before the last load. The one played until now is kept for undo.
 *  The page has to be loaded anew after it: the game holds some of this in memory. */
export function play(store: Store, from: number | 'undo', now: number): Loaded {
  const next = from === 'undo' ? readUndo(store) : readSlots(store).slots[from]
  if (!next) return no(GONE)
  const data = takeBase(store)
  const before = get(store, UNDO_KEY)
  try {
    if (data) store.setItem(UNDO_KEY, JSON.stringify({ name: defaultName(baseOf(data)!.faction), savedAt: now, data }))
  } catch {
    return no(NO_ROOM)
  }
  if (putBase(store, next.data)) return { ok: true, data: next.data }
  try {
    if (before === null) store.removeItem(UNDO_KEY)
    else store.setItem(UNDO_KEY, before)
  } catch {
    // (then undo leads back to the base still being played)
  }
  return no(NO_ROOM)
}

// ---- as a file ----

export const exportSlot = (s: Slot): string => JSON.stringify({ format: FILE.format, version: FILE.version, ...s }, null, 1)

export const fileName = (s: Slot): string =>
  `elemental-base-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'save'}.json`

export function parseFile(text: string): { slot: Slot } | { error: string } {
  if (text.length > FILE.most) return { error: 'That is too big to be a saved base.' }
  let v: Raw | null
  try {
    v = record(JSON.parse(text))
  } catch {
    return { error: 'That is not a saved base, or it is cut short.' }
  }
  if (v?.format !== FILE.format) return { error: 'That is not a saved base.' }
  if (typeof v.version === 'number' && v.version > FILE.version) return { error: NEWER }
  const slot = readSlot(v)
  return slot ? { slot } : { error: 'There is no base in it.' }
}

/** Puts a file's base into an empty slot. It is not played until it is loaded. */
export function importTo(store: Store, i: number, text: string): Done {
  const read = parseFile(text)
  if ('error' in read) return no(read.error)
  return change(store, (slots) => {
    if (!held(i)) return no(GONE)
    if (slots[i]) return no('That slot is in use.')
    slots[i] = read.slot
    return { ok: true }
  })
}
