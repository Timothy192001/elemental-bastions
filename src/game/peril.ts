// Combat depth Step 21: the Lightning redirect (D7, after Sekiro's lightning reversal). Pure: no DOM, no Three.
// A Lightning (Fire's control move) that reaches someone in the air is caught and thrown back: no damage to them,
// the bolt goes back towards the caster and hits the nearest foe that way for x1.2. On the ground only a Fire captain who presses heavy
// as it strikes (within `window` s) can catch it, and a shogun bot sometimes. (Step 31 adds the peril attacks.)

import type { ElementId } from './elements.ts'

export const REDIRECT = {
  /** a heavy pressed this long before the strike catches it on the ground (Fire only) */
  window: 0.25,
  /** the thrown-back bolt's damage multiplier */
  damage: 1.2,
  /** a shogun bot on the ground catches it this often */
  botChance: 0.5,
  /** the bolt back looks for a foe in front within this range (m) and cone (cosine) */
  range: 14,
  cone: 0.5,
}

/** Is this Lightning caught? `sinceHeavy`: seconds since the target pressed heavy (99 = not lately). */
export function canRedirect(airborne: boolean, sinceHeavy: number, element: ElementId, shogunBot: boolean, roll: number): boolean {
  if (airborne) return true
  if (element === 'fire' && sinceHeavy <= REDIRECT.window) return true
  return shogunBot && roll < REDIRECT.botChance
}

/** Which of `foes` (relative positions) the bolt goes back to: the nearest in front, or -1. */
export function redirectTarget(faceX: number, faceZ: number, foes: readonly { dx: number; dz: number }[]): number {
  let best = -1
  let bestD = REDIRECT.range
  for (let i = 0; i < foes.length; i++) {
    const d = Math.hypot(foes[i].dx, foes[i].dz)
    if (d > bestD || d < 1e-6) continue
    if ((faceX * foes[i].dx + faceZ * foes[i].dz) / d < REDIRECT.cone) continue
    best = i
    bestD = d
  }
  return best
}

// ---------------------------------------------------------------------------------------------------------------
// Combat depth Step 31 (D10): peril attacks and attack tokens.
// A peril shows a red glyph ring under the attacker and a two-note chime 0.6 s before it lands, and each kind has
// one right answer: THRUST (Read Counter = dodge forward, or sidestep), SWEEP (jump; jump again on the attacker
// within 0.4 s = Head Stomp), GRAB (dodge to the side or jump), STORM (jump and redirect, or roll out). None of them
// can be blocked or parried: a block takes the whole blow.

export type PerilKind = 'thrust' | 'sweep' | 'grab' | 'storm'

export const PERIL = {
  warn: 0.6,
  /** reach in metres from the attacker (the thrust dashes it, the storm lands on the target) */
  reach: { thrust: 9, sweep: 4.2, grab: 2.8, storm: 8 } as Record<PerilKind, number>,
  /** damage as a multiple of the attacker's own hit */
  damage: { thrust: 2.4, sweep: 1.8, grab: 2.2, storm: 2.0 } as Record<PerilKind, number>,
  /** a grab binds the victim this long */
  grabHold: 1.5,
  /** the thrust carries the attacker to 1 m short of where the target stood */
  thrustStop: 1,
  /** Head Stomp: jump again within this of the sweep, this close to the attacker */
  stompWindow: 0.4,
  stompRange: 2.8,
  stompBalance: 50,
  stompBounce: 7,
  /** Read Counter on a thrust: balance put on the attacker */
  counterBalance: 40,
  /** seconds between one fighter's perils (bots) */
  cooldown: { brute: 9, captain: 8, warlord: 7, rival: 6 } as Record<string, number>,
  /** how often a bot victim finds the right answer, by skill */
  botAnswer: { recruit: 0.2, samurai: 0.45, shogun: 0.7, master: 0.8 } as Record<string, number>,
  /** the dodge counts as "forward" / "sideways" by its direction against the line to the attacker */
  forwardDot: 0.5,
  sideDot: 0.6,
}

/** the original names (D10, D11) */
export const PERIL_NAME: Record<string, string> = {
  brute: 'Crushing Grab',
  'warlord-sweep': 'Iron Sweep',
  'warlord-grab': 'Hollow Grasp',
  'captain-fire': 'Ember Lunge',
  'captain-water': 'Undertow Sweep',
  'captain-earth': 'Boulder Grip',
  'captain-air': 'Piercing Gust',
}

/** a shogun captain's one peril, by element */
export const CAPTAIN_PERIL: Record<ElementId, PerilKind> = { fire: 'thrust', water: 'sweep', earth: 'grab', air: 'thrust' }

/** The victim's state when the peril lands. `dodgeDot`: the dodge direction against the line to the attacker
 * (1 = straight at it, 0 = sideways, -1 = away); NaN when not dodging. */
export interface PerilDefence {
  airborne: boolean
  dodging: boolean
  dodgeDot: number
  blocking: boolean
}

export type PerilOutcome = 'hit' | 'avoided' | 'countered'

export function perilOutcome(kind: PerilKind, d: PerilDefence): PerilOutcome {
  const side = d.dodging && Math.abs(d.dodgeDot) < PERIL.sideDot
  switch (kind) {
    case 'thrust':
      if (d.dodging && d.dodgeDot >= PERIL.forwardDot) return 'countered' // Read Counter
      return side ? 'avoided' : 'hit'
    case 'sweep':
      return d.airborne ? 'avoided' : 'hit'
    case 'grab':
      return d.airborne || side ? 'avoided' : 'hit'
    case 'storm':
      if (d.airborne) return 'countered' // caught and thrown back (D7)
      return d.dodging ? 'avoided' : 'hit'
  }
}

/** Head Stomp after a jumped sweep. */
export function headStomp(sinceSweep: number, dist: number, jumpedAgain: boolean): boolean {
  return jumpedAgain && sinceSweep >= 0 && sinceSweep <= PERIL.stompWindow && dist <= PERIL.stompRange
}

/** The right answer for a bot victim to try, or null. */
export function perilAnswer(kind: PerilKind): 'jump' | 'sidestep' {
  return kind === 'sweep' || kind === 'storm' ? 'jump' : 'sidestep'
}

/** Attack tokens (D10): how many melee attackers may start a swing on the player at once. */
export const TOKENS = { recruit: 1, samurai: 2, shogun: 3, master: 3, hold: 0.9, ringMin: 3, ringMax: 5 } as const

/** The classic modes that take turns as well: open battles where a crowd can close round the player. (Last Stand and the
 *  Fortress Siege are balanced on being swarmed, a duel has one foe.) */
export const TURN_MODES: readonly string[] = ['siege', 'conquest']

export function tokenCap(skill: string): number {
  return skill === 'recruit' ? TOKENS.recruit : skill === 'shogun' ? TOKENS.shogun : skill === 'master' ? TOKENS.master : TOKENS.samurai
}

/** May `id` start a swing on the player? `holders` maps attacker id -> token expiry time. Prunes old tokens. */
export function takeToken(holders: Map<number, number>, id: number, now: number, skill: string): boolean {
  for (const [k, until] of holders) if (until <= now) holders.delete(k)
  if (holders.has(id) || holders.size < tokenCap(skill)) {
    holders.set(id, now + TOKENS.hold)
    return true
  }
  return false
}
