// When the hero of a siege may let their fists sink (pure), and every number of it. The distances are those of the soldiers
// around them (siege-ranks-at-ease), so that an army and its hero raise their guard at the same enemy.
import { EASE as RANKS } from '../siege-ranks-at-ease/rules.ts'

export const REST = {
  /** an enemy this near (m) and the fists are up; they come down once nobody is within `clear` */
  alarm: RANKS.alarm,
  clear: RANKS.clear,
  /** how often (s) it is looked round for one */
  look: RANKS.look,
  /** seconds the guard is kept after a blow, a skill, a block, a dodge or a hit */
  wary: RANKS.wary,
  /** seconds on the spot before the guard goes: whoever only stops to turn or to aim keeps it */
  still: 1.4,
  /** m/s under which a body stands */
  stand: 0.1,
  /** seconds in which the fists come down, go up again as an enemy comes near, and are up for a move, a step or a guard */
  settle: 0.8,
  rouse: 0.28,
  act: 0.12,
} as const

/** What is seen of the hero in a tick. */
export interface Seen {
  /** in a move, a guard, a hit or anything else that is fighting */
  busy: boolean
  /** on both boots, going nowhere and not about to */
  standing: boolean
  /** an enemy is near */
  near: boolean
}

export class Rest {
  /** at ease now */
  on = false
  private quiet: number = REST.wary
  private still: number = REST.still

  step(dt: number, s: Seen): boolean {
    this.quiet = s.busy ? 0 : this.quiet + dt
    this.still = s.standing && !s.busy ? this.still + dt : 0
    this.on = !s.near && this.quiet >= REST.wary && this.still >= REST.still
    return this.on
  }

  /** Somebody who has stood there for a while: a siege that begins finds its hero at ease. */
  reset(): void {
    this.on = false
    this.quiet = REST.wary
    this.still = REST.still
  }
}

export interface Spot { readonly x: number; readonly z: number }
interface Other extends Spot { readonly side: string; readonly alive: boolean }

/** Somebody of another side than `side` is on their feet within `far` metres of `at`. */
export function threatened(at: Spot, side: string, all: readonly Other[], far: number): boolean {
  for (const f of all) {
    if (f.side === side || !f.alive) continue
    const dx = f.x - at.x
    const dz = f.z - at.z
    if (dx * dx + dz * dz < far * far) return true
  }
  return false
}
