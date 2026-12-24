// The tempers of the base that is in use. They are kept with that base in the player's save slots (base-save-slots'
// `extras`), so another base has its own, and they are copied and deleted with it. No storage key of our own.
import { activeBase, changeBaseSlots, loadBaseSlots, saveBaseCity } from '../../bases/city-expansion/base-save-slots/index.ts'
import { readTempers, worked, type Grade, type LiveStat, type Temper, type Tempers } from './rules.ts'

/** The name they have among a base's extras. */
export const TEMPER_KEY = 'blacksmith-forging'

export interface SavedTempers {
  /** the save slot */
  slot: string
  /** what the player called that base */
  name: string
  tempers: Tempers
}

export function loadTempers(): SavedTempers {
  const { id, city, extras } = activeBase(loadBaseSlots())
  return { slot: id, name: city.name, tempers: readTempers(extras[TEMPER_KEY]) }
}

export interface Kept {
  temper: Temper | undefined
  /** a sentence for the player if the device did not take it */
  error: string | null
}

/** Puts a finished run on one base's piece, read anew from storage. A run that gained nothing writes nothing. */
export function keepWork(slot: string, piece: string, stat: LiveStat, grade: Grade, tier: number): Kept {
  const own = loadBaseSlots().bases.find((b) => b.id === slot)
  const was = own && readTempers(own.extras[TEMPER_KEY])[piece]
  if (own && worked(was, stat, grade, tier) === was) return { temper: was, error: null }
  let temper = was
  const done = changeBaseSlots((s) => {
    const base = s.bases.find((b) => b.id === slot)
    if (!base) return { ok: false, error: 'That base is no longer there' }
    const all = readTempers(base.extras[TEMPER_KEY])
    temper = worked(all[piece], stat, grade, tier)
    if (temper) all[piece] = temper
    return saveBaseCity(s, slot, base.city, { ...base.extras, [TEMPER_KEY]: all })
  })
  return done.ok ? { temper, error: null } : { temper: was, error: done.error }
}
