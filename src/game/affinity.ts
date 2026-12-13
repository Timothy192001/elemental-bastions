// Combat depth Step 20: the counter triangle (D5). Pure: no DOM, no Three. Water beats Fire, Fire beats Air, Air
// beats Earth, Earth beats Water; the same element and the pairs across (Fire-Earth, Water-Air) are neutral.
// ALIGNED (you beat them): more damage and balance, their parries against you get a smaller window; AGAINST (they
// beat you): less damage. The Harmonist aligns by the element it is bending now (bendEl). Setting "Element
// advantage" (on by default) turns it all off.

import type { ElementId } from './elements.ts'

export const AFFINITY = {
  aligned: { damage: 1.12, balance: 1.25, parryWindow: -0.03 },
  against: { damage: 0.92 },
}

/** Who each element beats. */
export const BEATS: Record<ElementId, ElementId> = { water: 'fire', fire: 'air', air: 'earth', earth: 'water' }

export type Affinity = 'aligned' | 'against' | 'neutral'

/** The attacker's standing against the defender (`on`: the setting). */
export function affinity(att: ElementId, def: ElementId, on = true): Affinity {
  if (!on || att === def) return 'neutral'
  if (BEATS[att] === def) return 'aligned'
  if (BEATS[def] === att) return 'against'
  return 'neutral'
}

export function affinityDamage(a: Affinity): number {
  return a === 'aligned' ? AFFINITY.aligned.damage : a === 'against' ? AFFINITY.against.damage : 1
}

export function affinityBalance(a: Affinity): number {
  return a === 'aligned' ? AFFINITY.aligned.balance : 1
}

/** Change to the DEFENDER's parry window when the attacker is aligned against them (s, negative = smaller). */
export function affinityParry(a: Affinity): number {
  return a === 'aligned' ? AFFINITY.aligned.parryWindow : 0
}
