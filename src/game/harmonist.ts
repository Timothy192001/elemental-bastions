// The Harmonist (MASTER_PLAN 9.5): the bender who uses all four elements. Pure rules, no DOM or Three.
//
// A Harmonist has no single element move set. The Swap button steps through one list of eight moves,
// two per element, and the element of the move picked becomes the element the captain bends with
// (punches, fist looks, effects, sounds). The faction (team, home city, flight, Art) stays the same.
//
// The price of having every answer: each move costs more Energy and hits a little softer. Flow rewards
// using the swap: the first move within a short window after switching to another element costs the
// normal amount.

import type { ElementId } from './elements.ts'
import type { MoveSlot } from './techniques.ts'

/** The player's bending: their bastion's element, or the Harmonist (all four). */
export type BenderKind = 'element' | 'harmonist'
export const BENDER_ORDER: readonly BenderKind[] = ['element', 'harmonist']
export const BENDER_NAMES: Record<BenderKind, string> = { element: 'Element', harmonist: 'Harmonist' }
export const BENDER_NOTES: Record<BenderKind, string> = { element: 'your bastion', harmonist: 'all four' }

export function normalizeBender(raw: unknown): BenderKind {
  return raw === 'harmonist' ? 'harmonist' : 'element'
}

export interface HarmonyMove {
  el: ElementId
  slot: MoveSlot
}

/** The Swap cycle: fire, water, earth, air, two moves each, the order Swap goes through them. */
export const HARMONY_MOVES: readonly HarmonyMove[] = [
  { el: 'fire', slot: 'tech2' }, // Fire Volley
  { el: 'fire', slot: 'sig' }, // Flamethrower
  { el: 'water', slot: 'sig' }, // Water Whip
  { el: 'water', slot: 'tech1' }, // Ice Daggers
  { el: 'earth', slot: 'tech1' }, // Boulder Toss
  { el: 'earth', slot: 'tech2' }, // Earth Wave
  { el: 'air', slot: 'tech2' }, // Air Cannon
  { el: 'air', slot: 'sig' }, // Tornado
]

export const HARMONY = {
  /** Energy cost multiplier on every move (and on the flamethrower's drain). */
  costMul: 1.25,
  /** Seconds after switching to another element in which the first move costs the normal amount. */
  flowWindow: 2,
  /** Damage multiplier on everything a Harmonist deals. */
  damage: 0.85,
  /** Colours of the four parts of the look: legs earth green, chest fire red, arms water blue, robe air orange. */
  colors: { earth: 0x4f8a3a, fire: 0xc8341f, water: 0x2f6fc4, air: 0xe08a2c } as Record<ElementId, number>,
}

/** The index after `i` in the Swap cycle (`back` goes the other way). */
export function nextHarmony(i: number, back = false): number {
  const n = HARMONY_MOVES.length
  const k = Number.isFinite(i) ? Math.trunc(i) : 0
  return (((k + (back ? -1 : 1)) % n) + n) % n
}

export function harmonyMove(i: number): HarmonyMove {
  const n = HARMONY_MOVES.length
  const k = Number.isFinite(i) ? Math.trunc(i) : 0
  return HARMONY_MOVES[((k % n) + n) % n]
}

/**
 * Energy for a move. `harmonist` false is the plain cost. `flow` is true when the Harmonist switched to
 * this element within `HARMONY.flowWindow` and has not used a move since.
 */
export function moveCost(base: number, harmonist: boolean, flow = false): number {
  if (!harmonist || flow) return base
  return base * HARMONY.costMul
}

/** Is a move now in the flow window? `sinceSwitch` is seconds since the element last changed. */
export function inFlow(sinceSwitch: number, used: boolean): boolean {
  return !used && sinceSwitch >= 0 && sinceSwitch <= HARMONY.flowWindow
}

export function damageScale(harmonist: boolean): number {
  return harmonist ? HARMONY.damage : 1
}

/** The emblem / HUD colour of the element in use. */
export function stanceColor(el: ElementId): number {
  return HARMONY.colors[el]
}

/**
 * A bot Harmonist's pick (for the Last Stand allies, 9.3): an index into `HARMONY_MOVES` by the distance
 * to its target. Close: earth or fire; middle: water; far: air or fire volley. `roll` in [0, 1).
 */
export function pickBotStance(dist: number, roll: number): number {
  const two = roll < 0.5 ? 0 : 1
  if (dist < 6) return two === 0 ? 4 : 1 // Boulder Toss / Flamethrower
  if (dist < 14) return two === 0 ? 5 : 3 // Earth Wave / Ice Daggers
  if (dist < 24) return two === 0 ? 2 : 0 // Water Whip / Fire Volley
  return two === 0 ? 6 : 7 // Air Cannon / Tornado
}
