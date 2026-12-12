// Combat depth Steps 6-7: what a perfect defence earns (D2, D2b). Pure: no DOM, no Three. game.ts reads these
// numbers in `onParry` / the dodge check and asks the CombatRunner for the bonus windows.

import type { ElementId } from './elements.ts'

export const REWARD = {
  /** a perfect parry */
  perfect: {
    hitStop: 0.1,
    slowScale: 0.35,
    slowTime: 0.35,
    /** the next strike within `riposteTime` s: +40% damage, +20 balance, cannot be blocked */
    riposteTime: 0.8,
    riposteDmg: 1.4,
    riposteBal: 20,
  },
  /** element parry flavours */
  earthArmour: 0.6,
  fireScorch: 2,
  fireScorchDps: 4,
  waterWindow: 0.03,
}

export type ParryFlavour = 'absorb' | 'scorch' | 'evade' | 'redirect'

/** The element's parry flavour (Air's is a longer perfect-dodge window, Step 7). */
export function parryFlavour(el: ElementId): ParryFlavour {
  return el === 'earth' ? 'absorb' : el === 'fire' ? 'scorch' : el === 'air' ? 'evade' : 'redirect'
}

/** Extra parry window seconds for an element (Water). */
export function parryExtra(el: ElementId): number {
  return el === 'water' ? REWARD.waterWindow : 0
}
