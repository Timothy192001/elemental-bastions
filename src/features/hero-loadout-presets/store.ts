// The loadouts of the save slot that is in use. They are kept with its base (base-save-slots' `extras`), so another slot has
// its own, and they are copied, shared and deleted with it. No storage key of our own.
import { activeBase, changeBaseSlots, loadBaseSlots, saveBaseCity } from '../../bases/city-expansion/base-save-slots/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { readFaction, withFaction, type FactionLoadouts } from './rules.ts'

/** The name they have among a base's extras. */
export const LOADOUT_KEY = 'hero-loadout-presets'

export interface SlotLoadouts extends FactionLoadouts {
  /** the save slot */
  slot: string
  /** what the player called that base */
  base: string
}

export function loadLoadouts(f: FactionId): SlotLoadouts {
  const { id, city, extras } = activeBase(loadBaseSlots())
  return { slot: id, base: city.name, ...readFaction(f, extras[LOADOUT_KEY]) }
}

/** Changes one faction's part of one save slot, read anew from storage. Gives a sentence for the player if it was not kept. */
export function changeLoadouts(slot: string, f: FactionId, change: (was: FactionLoadouts) => FactionLoadouts): string | null {
  const done = changeBaseSlots((s) => {
    const base = s.bases.find((b) => b.id === slot)
    if (!base) return { ok: false, error: 'That base is no longer there' }
    return saveBaseCity(s, slot, base.city, { ...base.extras, [LOADOUT_KEY]: withFaction(base.extras[LOADOUT_KEY], f, change) })
  })
  return done.ok ? null : done.error
}
