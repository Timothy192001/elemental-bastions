// The timing of a guard, by faction, and how a press on Block is read (pure: no page, no three.js). The parry itself is the
// game's (`src/game/guard.ts`): Block at most 0.18 s before a blow throws it off, at most 0.067 s is a perfect parry. Each
// faction gets one small edge on top of that, never less than what the game gives everybody.
import type { FactionId } from '../../bases/core/index.ts'
import { GUARD, parryWindowFor } from '../../game/guard.ts'

export interface Edge {
  /** seconds more in which a blow is parried (Tide's is the game's own), and of those that make it a perfect one */
  readonly window: number
  readonly perfect: number
  /** so many hasty presses in a row do not make the window smaller */
  readonly forgiven: number
  /** after a parry the guard, still held, goes on parrying for so long (s), once a press */
  readonly after: number
}

export const EDGES: Readonly<Record<FactionId, Edge>> = {
  flame: { window: 0, perfect: 0.028, forgiven: 0, after: 0 },
  tide: { window: 0.03, perfect: 0, forgiven: 0, after: 0 },
  stone: { window: 0, perfect: 0, forgiven: 0, after: 0.3 },
  gale: { window: 0, perfect: 0, forgiven: 1, after: 0 },
}

/** Trial 2 has a guard of its own: no perfect parry, and no parry at all from a guard that was down for less than `again`. */
export const TRIAL2 = {
  /** Flame has no perfect part to make longer there: it gets this much more window (s) */
  flame: 0.03,
  /** Gale's guard is ready again this soon (s; the game's is 0.4) */
  again: 0.2,
} as const

/** What is read and written of the game's guard. */
export interface Guard {
  readonly holding: boolean
  readonly btn: boolean
  readonly sincePress: number
  readonly mash: number
  parryT: number
  window: number
  perfectLen: number
}

/** A press has just gone down: its window by the faction's edge. */
export function openGuard(g: Guard, e: Edge): void {
  const mash = Math.max(0, g.mash - e.forgiven)
  const { window } = parryWindowFor(mash, e.window)
  // (never less than the game gave it)
  if (window > g.window) g.window = window
  const perfect = Math.min(g.window, Math.max(0, GUARD.perfectWindow + e.perfect - GUARD.mashStep * mash))
  if (perfect > g.perfectLen) g.perfectLen = perfect
  if (g.holding) g.parryT = Math.max(g.parryT, g.window - g.sincePress)
}

/** A blow was parried: Stone's guard goes on parrying while it is held. */
export function keepOpen(g: Guard, e: Edge): void {
  if (!g.holding || e.after <= g.parryT) return
  g.parryT = e.after
  g.window = g.sincePress + e.after
}

/** The window of a fresh press, and the part of it that is a perfect parry (s). */
export const windowOf = (f: FactionId, trial2: boolean): number => GUARD.parryWindow + EDGES[f].window + (trial2 && f === 'flame' ? TRIAL2.flame : 0)
export const perfectOf = (f: FactionId, trial2: boolean): number => (trial2 ? 0 : GUARD.perfectWindow + EDGES[f].perfect)

// ---- how it was timed --------------------------------------------------------------------------------------------------

export type Grade = 'perfect' | 'parry' | 'early' | 'late'

export const READ = {
  /** pressed this much before the window opened, or this much after the blow, it was meant for that blow (s) */
  early: 0.18,
  late: 0.12,
  /** how long it is shown (s) */
  life: 0.9,
} as const

/** A blow met the guard `lead` seconds after the press. null: nothing to tell (a guard held up long before, or Stone's still open). */
export function gradeOf(parried: boolean, perfect: boolean, lead: number, window: number): Grade | null {
  if (parried) return lead > window + 1e-6 ? null : perfect ? 'perfect' : 'parry'
  return lead <= window + READ.early ? 'early' : null
}

/** How a press was timed: `lead` seconds before the blow (below 0: after it), and the window it had. The same object always. */
export interface Reading {
  /** counts up with each new one */
  n: number
  grade: Grade
  lead: number
  window: number
  perfect: number
}
