// How the soldiers of a base siege fight: which blow comes next, by role, and how long it is shown. Pure.
import type { TroopRole } from '../../bases/army/roster/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { COMBOS, COMBO_LAST, isKick } from '../../game/combo.ts'

/** Blows in an element's chain; the last is the finisher. */
export const CHAIN = COMBO_LAST + 1

export const BLOW = {
  /** seconds a siege's own clock gives a blow (`f.swing` runs from 0 to this; stage3.ts, match.ts) */
  swing: 0.6,
  /** pictures a second that are kept of a blow; the shader blends between two in a straight line, and a foot goes over a metre
   *  from one to the next, so these are more than the crowd's own 20 */
  fps: 24,
  /** seconds in the guard before each blow is taken down, so that it starts from there */
  settle: 0.7,
  /** who has struck and walks on faster than this (m/s) leaves the rest of the blow */
  leave: 0.9,
  /** ... and so does who is hit after it, for this long (s; army.ts `crowdPose`) */
  flinch: 0.3,
  /** soldiers followed at once: both sides of the largest siege, the fallen included */
  most: 520,
} as const

/** The seconds blow `step` lasts: the hero's own. */
export const lasts = (el: ElementId, step: number): number => COMBOS[el][step].dur

/** Pictures kept of a blow, both ends included. */
export const picturesOf = (el: ElementId, step: number): number => Math.round(lasts(el, step) * BLOW.fps) + 1

const all = Array.from({ length: CHAIN }, (_, i) => i)

/**
 * The blows of a role, in turn. The vanguard goes through the whole chain. A shieldbearer keeps to short blows and a kick from
 * behind the shield, a breacher to the heavy end of the chain, and who throws from afar uses the hands only.
 */
export function blowsOf(el: ElementId, role: TroopRole): readonly number[] {
  const hands = all.filter((i) => !isKick(el, i))
  const kicks = all.filter((i) => isKick(el, i))
  if (role === 'ranged') return hands
  if (role === 'shieldbearer') return [hands[0], hands[1], hands[0], kicks[0]]
  if (role === 'breacher') return [CHAIN - 2, 1, CHAIN - 1]
  return all
}
