// One account for every hold of a one-on-one or team match, whoever asks for it (pure). The game's own hold (feel.ts), the
// chain's and the counter's (combat-combos-parry), the Arena's FLOW and ANSWER (arena-combat-balance) and ours each keep
// a gap of their own, and none knew of the others: a big one may always start, so blows from several sides could run into
// one long standstill. Here the time the world was really held is counted, and what is left of it is all anybody gets.
import { HIT_STOP_MAX } from '../../game/assist.ts'

export const METER = {
  /** seconds the world is held without a break, however many ask */
  most: HIT_STOP_MAX,
  /** seconds of holding there are in store, and how many come back in a second that is not held. (A whole chain of the
   *  player's with a kick in it holds about 0.18 s and takes over a second: it is never cut.) */
  room: 0.3,
  back: 0.35,
  /** a hold shorter than this is not felt, only seen as a stutter: none at all then */
  least: 0.02,
} as const

export class HoldMeter {
  /** counts, and says no; off: everybody gets what they ask for */
  on = false
  /** our own hold has the world standing quite still in this frame: the game takes no step, and sees no button */
  still = false
  private run = 0
  private room: number = METER.room

  /** Once a frame, in real seconds. `held`: the world was held in it. */
  step(dt: number, held: boolean): void {
    if (held) {
      this.run += dt
      this.room = Math.max(0, this.room - dt)
    } else {
      this.run = 0
      this.room = Math.min(METER.room, this.room + METER.back * dt)
    }
  }

  /** How much of a hold of `s` seconds there may be now; 0: none. */
  grant(s: number): number {
    if (!this.on) return s
    const g = Math.min(s, METER.most - this.run, this.room)
    return g >= METER.least ? g : 0
  }

  start(on: boolean): void {
    this.on = on
    this.still = false
    this.run = 0
    this.room = METER.room
  }
}

/** The one of the running game. */
export const holds = new HoldMeter()
