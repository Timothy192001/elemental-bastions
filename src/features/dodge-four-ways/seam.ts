// The one file that touches the engine's move field. (Its names are older than the game's own words; they go no further than
// these lines.)
import { BendRunner as MoveRunner } from '../../game/bending-run.ts'
import type { BendShow as Shown, CaptainState } from '../../game/captain.ts'

export { MoveRunner }
export type { Shown }
export type Move = NonNullable<ReturnType<MoveRunner['state']>>

/** The clip the body is told to show, for as long as a move lasts. */
export const shownOf = (s: CaptainState): Shown | null => s.bend
export const show = (s: CaptainState, v: Shown | null): void => void (s.bend = v)
