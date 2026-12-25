// The squads of the base that is in use. They are kept with that base in the player's save slots (base-save-slots'
// `extras`), so they are switched, copied, shared and deleted together with it, and nothing here has a storage key of its own.
import { activeBase, changeBaseSlots, loadBaseSlots, saveBaseCity } from '../../bases/city-expansion/base-save-slots/index.ts'
import { readSquads, writeSquads, type SquadSave } from './rules.ts'

/** The name the squads have among a base's extras. */
export const SQUADS_KEY = 'garrison-squad-banner'

export interface SlotSquads {
  /** the save slot */
  slot: string
  /** what the player called that base */
  name: string
  save: SquadSave
}

export function loadSquads(): SlotSquads {
  const { id, city, extras } = activeBase(loadBaseSlots())
  return { slot: id, name: city.name, save: readSquads(extras[SQUADS_KEY]) }
}

/** Changes the squads of one base (the one in use if none is named), read anew from storage. Gives a sentence for the
 *  player if it was not kept. */
export function changeSquads(change: (s: SquadSave) => SquadSave, slot?: string): string | null {
  const done = changeBaseSlots((s) => {
    const id = slot ?? activeBase(s).id
    const base = s.bases.find((b) => b.id === id)
    if (!base) return { ok: false, error: 'That base is no longer there' }
    const was = readSquads(base.extras[SQUADS_KEY])
    const now = change(was)
    if (now === was) return { ok: true, id, slots: s }
    return saveBaseCity(s, id, base.city, { ...base.extras, [SQUADS_KEY]: writeSquads(now) })
  })
  return done.ok ? null : done.error
}
