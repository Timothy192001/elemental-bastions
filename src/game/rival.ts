// Combat depth Step 32 (D11): rival captains. One named rival per enemy city takes the field in Siege and Conquest
// at 5:00 or once the player has 15 kills, whichever comes first, and does not return that match once beaten.
// Pure: names, numbers, when they come, their phases and perils. No DOM, no Three.

import type { ElementId } from './elements.ts'
import type { PerilKind } from './peril.ts'

export interface RivalDef {
  name: string
  title: string // "of the Ember Gate"
  perils: readonly [{ kind: PerilKind; name: string }, { kind: PerilKind; name: string }]
  /** trim colour on the armour (their own, not the city's) */
  trim: number
}

export const RIVALS: Record<ElementId, RivalDef> = {
  fire: { name: 'Akane', title: 'of the Ember Gate', perils: [{ kind: 'thrust', name: 'Cinder Lunge' }, { kind: 'storm', name: 'Falling Star' }], trim: 0xffd27a },
  water: { name: 'Nagisa', title: 'of the Deep Tide', perils: [{ kind: 'sweep', name: 'Riptide Sweep' }, { kind: 'grab', name: 'Drowning Grip' }], trim: 0xbff3ff },
  earth: { name: 'Ganjiro', title: 'the Unmoved', perils: [{ kind: 'grab', name: 'Mountain Grip' }, { kind: 'sweep', name: 'Fault Line' }], trim: 0xe8d6a0 },
  air: { name: 'Hibari', title: 'the Swift', perils: [{ kind: 'thrust', name: 'Needle Wind' }, { kind: 'storm', name: 'Downburst' }], trim: 0xfff1c8 },
}

// ---- tuning ---------------------------------------------------------------
export const RIVAL = {
  arriveAt: 300, // seconds into the match
  arriveKills: 15,
  /** hero (player captain) stats times this */
  hpK: 1.2,
  damageK: 1.2,
  pips: 2,
  /** health share where phase 2 and phase 3 start */
  phase2: 0.6,
  phase3: 0.3,
  /** seconds between perils per phase */
  perilEvery: [9, 6, 5] as readonly number[],
  /** phase 2+: moves this much faster */
  phaseSpeed: 1.1,
  pose: 0.8, // the phase change's pose, seconds
  /** spawns this far in front of the player, from the rival's city side */
  spawnDist: 22,
}

export function rivalFullName(el: ElementId): string {
  return `${RIVALS[el].name} ${RIVALS[el].title}`
}

/** Is it time to call the rival? */
export function rivalCall(time: number, kills: number): boolean {
  return time >= RIVAL.arriveAt || kills >= RIVAL.arriveKills
}

/** 1, 2 or 3 by health share across all pips (`pipsLeft` of `RIVAL.pips`, `hpShare` of the current pip). */
export function rivalPhase(pipsLeft: number, hpShare: number): 1 | 2 | 3 {
  const total = (Math.max(0, pipsLeft - 1) + Math.max(0, Math.min(1, hpShare))) / RIVAL.pips
  return total > RIVAL.phase2 ? 1 : total > RIVAL.phase3 ? 2 : 3
}

/** The announcer's line for an entrance / a new phase / the fall. */
export function rivalLine(el: ElementId, what: 'enter' | 2 | 3 | 'beaten'): string {
  const n = RIVALS[el].name
  if (what === 'enter') return `${rivalFullName(el)} takes the field!`
  if (what === 2) return `${n} grows fierce.`
  if (what === 3) return `${n} fights with her last breath.`.replace('her', el === 'earth' ? 'his' : 'her')
  return `Rival beaten: ${n} falls.`
}

/** Which of the rival's two perils next (they take turns). */
export function rivalPeril(el: ElementId, count: number): { kind: PerilKind; name: string } {
  return RIVALS[el].perils[count % 2]
}
