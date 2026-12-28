// The battle plans of an attack (pure: no page, no Three): who goes where, when the next part begins, what is said of it.
// Every number of the feature is in `PLAN`. World metres: the wall's face at `face`, the attackers come from -z.
import type { LaneId } from '../../bases/siege/field/index.ts'

export type PlanId = 'pincer' | 'feint' | 'column'
export type Part = 'gather' | 'strike'
/** Which of a plan's two parties a squad is in. */
export type Party = 0 | 1

export interface PlanInfo {
  id: PlanId
  name: string
  does: string
  /** pressed while the tray is open; 1 to 6 are the tray's own */
  key: string
  /** what the Orders button says in each part */
  word: Readonly<Record<Part, string>>
}

export const PLANS: readonly PlanInfo[] = [
  { id: 'pincer', name: 'Pincer', does: 'Both sides at once', key: 'Digit7', word: { gather: 'Pincer: forming', strike: 'Pincer: strike!' } },
  { id: 'feint', name: 'Feint', does: 'Lure, then hit', key: 'Digit8', word: { gather: 'Feint: luring', strike: 'Feint: strike!' } },
  { id: 'column', name: 'Shield March', does: 'Close up, storm', key: 'Digit9', word: { gather: 'Shields up', strike: 'Storm the wall!' } },
]
export const planOf = (id: PlanId): PlanInfo => PLANS.find((p) => p.id === id)!

export const PLAN = {
  /** seconds between two looks at the battle */
  look: 0.25,
  /** a squad has formed up this near its place (m), or once it is past it */
  near: 9,
  /** the most seconds the first party ready waits for the other, and a plan forms up at all */
  wait: 14,
  form: 30,
  /** a feint's lure has done its part this near the wall (m): under its guns, and with their second line on its road */
  lured: 36,
  /** a column lowers its shields and storms this near the wall (m), or after this long (s) */
  storm: 14,
  column: 45,
} as const

/** The road for the main blow: where the wall is most worn, else the side road nearer the hero. */
export function mainRoad(share: Readonly<Record<LaneId, number>>, heroX: number, roadX: Readonly<Record<LaneId, number>>): LaneId | null {
  const side: LaneId = Math.abs(roadX.left - heroX) <= Math.abs(roadX.right - heroX) ? 'left' : 'right'
  const order: LaneId[] = [side, side === 'left' ? 'right' : 'left', 'center']
  let best: LaneId | null = null
  for (const id of order) if (share[id] > 0 && (best === null || share[id] < share[best] - 0.02)) best = id
  return best
}

/** A lure walks where the most eyes are: the gate road, or the side away from the main blow if that goes there itself. */
export const lureRoad = (main: LaneId): LaneId => (main !== 'center' ? 'center' : 'left')

/** Shares squads (from the attackers' left to their right) out over the two parties. */
export function partyOf(plan: PlanId, i: number, n: number): Party {
  if (plan === 'feint') return i === Math.floor((n - 1) / 2) ? 1 : 0
  return plan === 'pincer' && i >= n / 2 ? 1 : 0
}
