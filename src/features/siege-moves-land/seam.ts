// The one file that touches the engine's move field. (Its files and types carry an older name of the game's own; they go no
// further than these lines.)
import { BendRunner as MoveRunner } from '../../game/bending-run.ts'
import {
  newBendWorld as makeField, stepBendWorld as stepField,
  type BendBody as Body, type BendFx as Happening, type BendHit as Hit, type BendThing as Thing, type BendWorld as Field,
} from '../../game/bending-world.ts'

export { MoveRunner, makeField, stepField }
export type { Body, Field, Happening, Hit, Thing }

/** What is read of the runner, and the one step of its own that is stood before. The player is the first of its sides. */
export interface Inside {
  readonly world: Field
  bodies: Body[]
  readonly sides: readonly { readonly f: { readonly body: Body } }[]
  readonly isOpen: boolean
  gather(): void
}
export const inside = (r: MoveRunner): Inside => r as unknown as Inside
