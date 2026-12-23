// Combat depth Steps 7-8: evasion (D2b). Pure: no DOM, no Three. A PERFECT dodge is one started just before a
// blow would land: the blow whiffs, the world slows, and the dodger's next attack is a COUNTER. A Read Counter is
// a forward dodge into a peril thrust's last moment. Shed Step (Step 8) is the substitution out of hit-stun.

import type { ElementId } from './elements.ts'

export const EVADE = {
  /** a dodge this long (or less) before the blow lands is perfect; Air's is longer (its parry flavour) */
  perfect: 0.12,
  perfectAir: 0.16,
  slowScale: 0.4,
  slowTime: 0.5,
  /** the counter: the next attack within `counterTime` s */
  counterTime: 0.8,
  counterDmg: 1.5,
  counterBal: 30,
  /** the after-image */
  ghostAlpha: 0.4,
  ghostTime: 0.3,
  /** Read Counter: forward into a peril thrust within its last `readLast` s */
  readLast: 0.25,
  readBal: 60,
  readStagger: 0.6,
  /** a dodge counts as forward when its direction is within this cosine of the attacker */
  readCos: 0.5,
}

/** Was a dodge started `timeToHit` s before a blow landed perfect, for this element? */
export function perfectDodge(timeToHit: number, element: ElementId): boolean {
  const w = element === 'air' ? EVADE.perfectAir : EVADE.perfect
  return timeToHit >= 0 && timeToHit <= w
}

export type AttackKind = 'light' | 'heavy' | 'thrust' | 'sweep' | 'grab' | 'shot'

/**
 * Read Counter: `dodgeDot` = the dodge's direction dotted with the direction to the attacker (1 = straight at him),
 * `timeLeft` = s until the thrust lands. Only a peril thrust, only forward, only in its last moment.
 */
export function readCounter(dodgeDot: number, attackKind: AttackKind, timeLeft: number): boolean {
  return attackKind === 'thrust' && dodgeDot >= EVADE.readCos && timeLeft >= 0 && timeLeft <= EVADE.readLast
}

/** The after-image's opacity `t` s after the dodge (0 when gone). */
export function ghostAlpha(t: number): number {
  if (t < 0 || t >= EVADE.ghostTime) return 0
  return EVADE.ghostAlpha * (1 - t / EVADE.ghostTime)
}

// Step 8: Shed Step -----------------------------------------------------------------------------------------------
export const SHED = {
  pips: 3,
  /** one pip comes back every `regen` s */
  regen: 12,
  blink: 4,
  iframes: 0.3,
  husk: 1.0,
  /** bots: chance to shed after the 3rd hit of a combo, by skill */
  botChance: { recruit: 0, samurai: 0.2, shogun: 0.5, master: 0.6 } as Record<string, number>,
  botAfterHits: 3,
  /** places to try round the attacker: behind, then each side, then a little nearer */
  tries: [Math.PI, Math.PI * 0.6, -Math.PI * 0.6, Math.PI * 0.5, -Math.PI * 0.5],
}

export interface ShedState {
  pips: number
  t: number
}

export function makeShed(): ShedState {
  return { pips: SHED.pips, t: 0 }
}

export function stepShed(s: ShedState, dt: number): void {
  if (s.pips >= SHED.pips) {
    s.t = 0
    return
  }
  s.t += dt
  while (s.t >= SHED.regen && s.pips < SHED.pips) {
    s.t -= SHED.regen
    s.pips++
  }
}

/** Shed is allowed while in hit-stun (flinch or combo), with a pip, and not while Broken. */
export function canShed(s: ShedState, hitStunned: boolean, broken: boolean): boolean {
  return s.pips > 0 && hitStunned && !broken
}

export function useShed(s: ShedState): void {
  if (s.pips > 0) s.pips--
}

/**
 * Where the shed lands: `SHED.blink` m from the attacker at (ax, az) facing `ayaw`, behind first, then beside;
 * `free(x, z)` says if a spot is clear (no wall, on the field). Null when nowhere is free (no shed then).
 */
export function shedSpot(ax: number, az: number, ayaw: number, free: (x: number, z: number) => boolean, dist = SHED.blink): { x: number; z: number } | null {
  for (const k of [1, 0.6]) {
    for (const off of SHED.tries) {
      const a = ayaw + off
      const x = ax + Math.sin(a) * dist * k
      const z = az + Math.cos(a) * dist * k
      if (free(x, z)) return { x, z }
    }
  }
  return null
}

/** Does a bot shed now? `hitsInCombo` = hits it took in the current combo, `roll` in 0..1. */
export function botSheds(skill: string, hitsInCombo: number, roll: number): boolean {
  return hitsInCombo >= SHED.botAfterHits && roll < (SHED.botChance[skill] ?? 0)
}
