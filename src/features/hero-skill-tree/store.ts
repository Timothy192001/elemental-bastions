// Mastery is kept with the base in use, among its `extras` in base-save-slots: every save slot has points and trees of its
// own, copied and deleted with it. No storage key of our own.
import { activeBase, changeBaseSlots, loadBaseSlots, saveBaseCity } from '../../bases/city-expansion/base-save-slots/index.ts'
import { readMastery, type Mastery } from './rules.ts'

/** The name it has among a base's extras. */
export const MASTERY_KEY = 'hero-skill-tree'

export interface Saved {
  slot: string
  /** what the player called that base */
  name: string
  mastery: Mastery
}

export function loadMastery(): Saved {
  const { id, city, extras } = activeBase(loadBaseSlots())
  return { slot: id, name: city.name, mastery: readMastery(extras[MASTERY_KEY]) }
}

/** Changes one slot's mastery, read anew from storage. A sentence for the player if the device did not take it. */
export function changeMastery(slot: string, change: (m: Mastery) => Mastery): string | null {
  const now = loadBaseSlots().bases.find((b) => b.id === slot)
  if (now) {
    const was = readMastery(now.extras[MASTERY_KEY])
    if (change(was) === was) return null // (nothing to write)
  }
  const done = changeBaseSlots((s) => {
    const base = s.bases.find((b) => b.id === slot)
    if (!base) return { ok: false, error: 'That base is no longer there' }
    return saveBaseCity(s, slot, base.city, { ...base.extras, [MASTERY_KEY]: change(readMastery(base.extras[MASTERY_KEY])) })
  })
  return done.ok ? null : done.error
}
