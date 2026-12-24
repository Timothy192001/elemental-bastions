// The save on this device: `loadSave`, `updateSave`, `writeSave`, `resetSave`. The only I/O here.
//
// Three places: the save, the one before it (used when the save is lost or damaged), and the last text that could not
// be read or came from a newer build, kept so that nothing is ever thrown away.
//
// `factions/save` still has its own small save, and the Faction Picker writes only there. It is read the first time
// (that is the move from version 1), written along with every save, and a faction chosen in it later is taken over.
import type { FactionId } from '../core/index.ts'
import { BASES_SAVE_KEY, isFactionId, loadBasesSave, writeBasesSave } from '../factions/save/index.ts'
import { seal, unseal } from './seal.ts'
import { GAME_SAVE_VERSION, basesPart, normalizeSave, type GameSave } from './shape.ts'

export const SAVE_KEY = 'elemental-bases-save-v2'
export const PREVIOUS_KEY = `${SAVE_KEY}-previous`
export const KEPT_KEY = `${SAVE_KEY}-kept`

export type SaveState =
  /** nothing stored yet */
  | 'new'
  | 'ok'
  /** brought forward from an older version */
  | 'migrated'
  /** the save was lost or damaged: this is the best that was left */
  | 'recovered'

export interface LoadedSave {
  save: GameSave
  state: SaveState
  /** When it was stored (ms); 0 when that is not known. */
  savedAt: number
}

interface Stored {
  save: GameSave
  savedAt: number
  /** The version that wrote it. */
  version: number
  /** The faction `factions/save` held when this was written. */
  picked: FactionId | null
  whole: boolean
}

/** The last save the device would not store (private browsing, storage full): kept until the page closes. */
let unsaved: string | null = null

function get(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function put(key: string, text: string): boolean {
  try {
    localStorage.setItem(key, text)
    return true
  } catch {
    return false
  }
}

function read(text: string | null): Stored | null {
  if (!text) return null
  try {
    const { body, whole } = unseal(text)
    const v = JSON.parse(body) as { save?: { version?: unknown }; savedAt?: unknown; picked?: unknown } | null
    const save = normalizeSave(v?.save)
    if (!v || !save) return null
    const version = v.save?.version
    return {
      save,
      savedAt: typeof v.savedAt === 'number' ? v.savedAt : 0,
      version: typeof version === 'number' ? version : 1,
      picked: isFactionId(v.picked) ? v.picked : null,
      whole,
    }
  } catch {
    return null // not JSON, or an older save that could not be brought forward
  }
}

/** The save on this device, or a fresh one. Never throws and never writes. */
export function loadSave(): LoadedSave {
  const bases = loadBasesSave()
  const text = unsaved ?? get(SAVE_KEY)
  const now = read(text)
  const before = now?.whole ? null : read(get(PREVIOUS_KEY))
  // a whole save first, then a damaged one that still reads
  const best = [now, before].find((s) => s?.whole) ?? [now, before].find((s) => s?.save.faction)
  if (!best) {
    const lost = text !== null || get(PREVIOUS_KEY) !== null
    return {
      save: normalizeSave(bases)!,
      state: lost ? 'recovered' : bases.faction ? 'migrated' : 'new',
      savedAt: 0,
    }
  }
  if (bases.faction && bases.faction !== best.picked) best.save.faction = bases.faction
  const state = best !== now || !best.whole ? 'recovered' : best.version < GAME_SAVE_VERSION ? 'migrated' : 'ok'
  return { save: best.save, state, savedAt: best.savedAt }
}

/** Store the whole save. False if the device would not take it (it then lasts until the page closes), or if it is no
 *  save at all. To change something use `updateSave`: a save read earlier may be out of date. */
export function writeSave(save: GameSave, now = Date.now()): boolean {
  const safe = normalizeSave(save, loadSave().save)
  if (!safe) return false

  const old = get(SAVE_KEY)
  const was = read(old)
  if (old) {
    // only a good save may take the place of the one before
    if (was?.whole && was.version <= GAME_SAVE_VERSION) put(PREVIOUS_KEY, old)
    else put(KEPT_KEY, old)
  }

  // (first: if the page dies between the two, the next load takes the faction from here)
  const pickedBefore = loadBasesSave().faction
  const picked = writeBasesSave(basesPart(safe)) ? safe.faction : pickedBefore
  const text = seal(JSON.stringify({ savedAt: now, picked, save: safe }))
  let done = put(SAVE_KEY, text)
  if (!done && get(KEPT_KEY) !== null) {
    // storage full: the player's progress goes before an unreadable text
    remove(KEPT_KEY)
    done = put(SAVE_KEY, text)
  }
  unsaved = done ? null : text
  return done
}

/** Read, change, store. `change` may alter what it gets or give back another save; what is returned is the stored save. */
export function updateSave(change: (save: GameSave) => GameSave | void): GameSave {
  const { save } = loadSave()
  writeSave(change(save) ?? save)
  return loadSave().save
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* no storage: nothing was there */
  }
}

/** Start again from nothing. */
export function resetSave(): void {
  unsaved = null
  for (const key of [SAVE_KEY, PREVIOUS_KEY, KEPT_KEY, BASES_SAVE_KEY]) remove(key)
}
