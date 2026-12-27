// What a fight has to give for traps to be laid in it. The raid on the walkable city (raid.ts) and the War Gate's siege
// (siege.ts) are the two there are; the tiles, the hand and the looks know only this.
import type { TrapLooks } from './looks.ts'
import type { Open, TrapField } from './rules.ts'

export interface Front {
  readonly field: TrapField
  readonly looks: TrapLooks
  /** the Orders drawer the tiles go into */
  readonly drawer: string
  /** what the ground is called where they may be laid */
  readonly place: string
  readonly open: Open
  /** The row nearest the wall, and which way the field lies from it: pointing short of it means the ground just before the wall. */
  readonly line: { readonly z: number; readonly out: 1 | -1 }
  readonly ground: (x: number, z: number) => number
  /** whether one may be laid now */
  readonly live: boolean
  /** seconds the fight went on since this was last asked */
  spent(): number
  dispose(): void
}
