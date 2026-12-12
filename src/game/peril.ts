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
