// How the four elements stand against each other in a Duel: the numbers laid over the Duel's own tables (`DUEL_ELEMENT`,
// `DUEL_PACE` in src/game/duel-pace.ts) while the feature is on. Only the Duel reads those, so no other mode changes.
// Measured in whole rounds of the built game, a middling scripted player on both ends of every pairing (lab/fairness.cjs),
// as they were:
//  - Flame: its moves took half as much again as anybody's, and as the foe it took twice as much a minute as Gale.
//  - Stone: takes 22% off every blow and has the hardest ones, with as much health as the others.
//  - Tide: many small blows, which Stone's skin and Flame's pressure left nothing of.
import { DUEL_ELEMENT, DUEL_PACE } from '../../game/duel-pace.ts'
import type { ElementId } from '../../game/elements.ts'

/** `health`: the captain's. `power`: what the player's element moves do. `rest`: how long the foe rests between attacks. */
export interface Share { health: number; power: number; rest: number }

export const BALANCE: Readonly<Record<ElementId, Share>> = {
  earth: { health: 112, power: 1, rest: 1.5 },
  water: { health: 130, power: 1.4, rest: 1.1 },
  fire: { health: 120, power: 0.82, rest: 1.35 },
  air: { health: 128, power: 1.35, rest: 1.05 },
}

export const OPENING_PACE = {
  /** nobody is attacked for so long after "Hajime!" (s) */
  grace: 1.6,
}

/** Lays the numbers over the Duel's tables. What comes back puts the old ones there again. */
export function applyBalance(): () => void {
  const was = { grace: DUEL_PACE.grace, of: (Object.keys(BALANCE) as ElementId[]).map((el) => ({ el, health: DUEL_ELEMENT[el].health, power: DUEL_ELEMENT[el].power, rest: DUEL_PACE.restOf[el] })) }
  const set = (el: ElementId, s: Share): void => {
    DUEL_ELEMENT[el].health = s.health
    DUEL_ELEMENT[el].power = s.power
    DUEL_PACE.restOf[el] = s.rest
  }
  for (const { el } of was.of) set(el, BALANCE[el])
  DUEL_PACE.grace = OPENING_PACE.grace
  return () => {
    for (const { el, ...s } of was.of) set(el, s)
    DUEL_PACE.grace = was.grace
  }
}
