// The decor of the base that is in use. It is kept with that base in the player's save slots (base-save-slots' `extras`), so
// it is switched, copied, shared and deleted together with it, and nothing here has a storage key of its own.
import { activeBase, changeBaseSlots, loadBaseSlots, saveBaseCity } from '../../bases/city-expansion/base-save-slots/index.ts'
import { placeProp, readDecor, writeDecor, type CityDecor, type PadId, type PropChoice } from './props.ts'

/** The name the decor has among a base's extras. */
export const DECOR_KEY = 'base-customization-props'

export interface SavedDecor {
  /** the save slot */
  slot: string
  /** what the player called that base */
  name: string
  decor: CityDecor
}

export function loadDecor(): SavedDecor {
  const { id, city, extras } = activeBase(loadBaseSlots())
  return { slot: id, name: city.name, decor: readDecor(extras[DECOR_KEY]) }
}

/** Puts something on a pad of one base, read anew from storage. Gives a sentence for the player if it was not kept. */
export function saveProp(slot: string, pad: PadId, choice: PropChoice | null): string | null {
  const done = changeBaseSlots((s) => {
    const base = s.bases.find((b) => b.id === slot)
    if (!base) return { ok: false, error: 'That base is no longer there' }
    const decor = placeProp(readDecor(base.extras[DECOR_KEY]), pad, choice)
    return saveBaseCity(s, slot, base.city, { ...base.extras, [DECOR_KEY]: writeDecor(decor) })
  })
  return done.ok ? null : done.error
}
