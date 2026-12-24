// The four building screens' shared state (`hub/`), out of the save and back into it. Pure.
import type { HubState } from '../hub/index.ts'
import type { GameSave } from './shape.ts'

export function hubStateOf(save: GameSave, now: number): HubState {
  const { gold, essence } = save.currencies
  return {
    resources: { gold, essence },
    workshop: save.base.workshop,
    items: save.items,
    camps: save.army.camps,
    at: save.army.campsAt || now,
  }
}

export function withHubState(save: GameSave, s: HubState): GameSave {
  return {
    ...save,
    currencies: { ...save.currencies, ...s.resources },
    base: { ...save.base, workshop: s.workshop },
    items: s.items,
    army: { ...save.army, camps: { ...s.camps }, campsAt: s.at },
  }
}
