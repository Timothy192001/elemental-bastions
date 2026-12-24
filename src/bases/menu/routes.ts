// Where the title screen's buttons lead (pure). Tests in menu.test.ts.
import { FACTION_NAMES, type FactionId } from '../core/index.ts'
import { newBasesSave, type BasesSave } from '../factions/save/index.ts'

export type MenuAct = 'continue' | 'new' | 'modes' | 'settings'

export type Route =
  /** `fresh`: a new game, so whatever the page still holds of an older base has to go */
  | { to: 'base'; faction: FactionId; fresh: boolean }
  | { to: 'picker' }
  /** a base would be lost: ask first */
  | { to: 'confirm' }
  | { to: 'modes' }
  | { to: 'settings' }

/** The buttons, the first one being the one Enter presses. */
export const menuActs = (save: BasesSave): readonly MenuAct[] =>
  save.faction ? ['continue', 'new', 'modes', 'settings'] : ['new', 'modes', 'settings']

export function routeOf(act: MenuAct, save: BasesSave): Route {
  if (act === 'modes' || act === 'settings') return { to: act }
  if (!save.faction) return { to: 'picker' }
  return act === 'continue' ? { to: 'base', faction: save.faction, fresh: false } : { to: 'confirm' }
}

/** The picker's answer to a new game: a starter save, and into the base with it. */
export const startNew = (faction: FactionId): { save: BasesSave; route: Route } => ({
  save: newBasesSave(faction),
  route: { to: 'base', faction, fresh: true },
})

/** The line over the buttons. */
export function saveLine(save: BasesSave): string {
  if (!save.faction) return 'Choose a faction and raise your first base.'
  const n = (v: number): string => v.toLocaleString('en-US')
  return `${FACTION_NAMES[save.faction]} · Base level ${n(save.base.level)} · ${n(save.resources.gold)} gold · ${n(save.resources.essence)} essence`
}
