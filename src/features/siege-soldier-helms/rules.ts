// Which helm a soldier of a base siege wears and in what colours (pure). README.md.
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { TroopRole } from '../../bases/army/roster/index.ts'

export type Helm = 'crested' | 'winged' | 'broad' | 'closed'
/** In the order they are drawn. */
export const HELMS: readonly Helm[] = ['crested', 'winged', 'broad', 'closed']

/** One outline a role, told apart from as far as a soldier can be seen: a crest, side plates, a wide hat, horns. */
export const HELM_OF: Readonly<Record<TroopRole, Helm>> = { vanguard: 'crested', shieldbearer: 'winged', ranged: 'broad', breacher: 'closed' }

/** What a faction's smiths work in (sRGB). The side's own colour is on the crest, the bands and the cloth. */
const METAL: Readonly<Record<FactionId, number>> = { stone: 0x9a9468, tide: 0xaec3d4, flame: 0x6d5f60, gale: 0xd9b26a }

export interface Dress { dye: number; metal: number }
/** The colours of one side. Where a faction fights its own, the defenders wear the darker dye. */
export function dressOf(side: 'attacker' | 'defender', attacker: FactionId, defender: FactionId): Dress {
  const own = side === 'attacker' ? attacker : defender
  const c = FACTION_COLORS[own]
  return { dye: side === 'defender' && attacker === defender ? c.dark : c.main, metal: METAL[own] }
}

/** The ranks of the walk-up are not told what they are: about what an army brings, the same one each time. `own` 0-1. */
export const rankRole = (own: number): TroopRole => (own < 0.5 ? 'vanguard' : own < 0.68 ? 'shieldbearer' : own < 0.9 ? 'ranged' : 'breacher')
