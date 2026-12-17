// The player's element pace in duel modes (Trial and Duel), pure (Tim 17 Dec: a video of an element duel as the bar:
// both fighters trade big element moves all the time). One on one, the player should be able to answer every big
// move of the foe with one of their own (about one large move every 3 s, with small ones between), so in duel modes
// only Energy starts refilling sooner after a move, refills a little faster, and big moves (base cost 25 and up:
// techniques, control and utility skills, walls, signature moves) cost less. Small moves (the Jab, a tapped Element
// Shot) cost the same, so tapping the shot does not get cheaper. Every other mode keeps SIGNATURE / MIGHT as they are.

import { SIGNATURE } from './signature.ts'
import { MIGHT } from './element-might.ts'

export const DUEL_PACE = {
  /** seconds after a spend before Energy refills (others: SIGNATURE.energy.delay 0.8) */
  delay: 0.45,
  /** refill multiplier on top of MIGHT.energy.regen */
  regenK: 1.2,
  /** a big move's cost multiplier on top of MIGHT.energy.cost */
  bigCostK: 0.8,
  /** a move of this base cost or more is big */
  bigFrom: 25,
}

/** Seconds after a spend before Energy refills. */
export function energyDelay(duel: boolean): number {
  return duel ? DUEL_PACE.delay : SIGNATURE.energy.delay
}

/** The refill multiplier (on SIGNATURE.energy.regen). */
export function energyRegenK(duel: boolean): number {
  return MIGHT.energy.regen * (duel ? DUEL_PACE.regenK : 1)
}

/** The cost multiplier for a move of base cost `base` (on top of MIGHT.energy.cost). */
export function duelCostK(base: number, duel: boolean): number {
  return duel && base >= DUEL_PACE.bigFrom ? DUEL_PACE.bigCostK : 1
}

/** Paid Energy for a move of base cost `base`. */
export function paidCost(base: number, duel: boolean): number {
  return base * MIGHT.energy.cost * duelCostK(base, duel)
}

/** Seconds of Energy a spend of `paid` takes to refill (delay, then the refill). */
export function refillTime(paid: number, duel: boolean): number {
  return energyDelay(duel) + paid / (SIGNATURE.energy.regen * energyRegenK(duel))
}
