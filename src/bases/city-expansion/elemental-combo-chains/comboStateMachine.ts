// Which strike of a chain is under way, when the next may take over, and how a flip turns into one (pure, tested).
//
//   ready --press--> strike 1 --press in its window--> strike 2 --press in its window--> finisher --rest--> ready
//   flip (back, side) --press, once round--> strike 2, or the one after the last that landed
//
// Call `step` once a tick; what happened comes back as events, in order, at their exact times whatever the tick's length.
import { flipSpin, FLIP, type FlipDir } from '../../../game/flip-arc.ts'
import type { FactionId } from '../../core/index.ts'
import { CHAIN, CHAINS, FLIP_CANCEL, type ChainStrike } from './comboChains.ts'

/** What the chain needs to know of a flip: which way it goes and how far round the body is (0..1). */
export interface FlipView {
  dir: FlipDir
  turned: number
}

/** The game's own flip (move.ts `MoveState`) as the chain wants it, or null while there is none. */
export function flipOfMove(mv: { flipT: number; flipDir: FlipDir }): FlipView | null {
  return mv.flipT >= 0 ? { dir: mv.flipDir, turned: flipSpin(mv.flipT / FLIP.time, mv.flipDir) } : null
}

export type ChainEvent =
  /** let go of the flip: the strike that follows has the body now */
  | { kind: 'flip-cancel'; dir: FlipDir }
  | { kind: 'strike'; index: number; strike: ChainStrike; fromFlip: FlipDir | null }
  /** the blow lands (`late`: this many seconds before the end of the tick) */
  | { kind: 'hit'; index: number; strike: ChainStrike; finisher: boolean; late: number }
  /** the last strike has run out and nothing followed it */
  | { kind: 'end'; index: number }

export type ChainPhase =
  | 'ready'
  /** the blow is still on its way: nothing takes over */
  | 'windup'
  /** it has landed; the next strike or a flip may take over as its window opens */
  | 'follow'
  /** the body is free, the chain still remembered */
  | 'linger'
  /** getting up out of a finisher */
  | 'rest'

const LAST = CHAIN.length - 1

export class ComboChain {
  faction: FactionId
  /** the strike under way or last done (-1 = none), and the seconds since it began */
  index = -1
  time = 0
  /** goes up with every strike */
  serial = 0

  private want = 0
  private flip: FlipDir | null = null
  /** the flip has been let go of already */
  private spent = false
  private afterFlip = 0
  /** the last strike that landed before the flip */
  private before = -1
  private readonly events: ChainEvent[] = []

  constructor(faction: FactionId) {
    this.faction = faction
  }

  get strike(): ChainStrike | null {
    return this.index < 0 ? null : CHAINS[this.faction][this.index]
  }

  get phase(): ChainPhase {
    const s = this.strike
    if (!s) return 'ready'
    if (this.time < s.hitAt) return 'windup'
    if (this.time < s.dur) return 'follow'
    return this.index === LAST ? 'rest' : 'linger'
  }

  /** A strike has the body. */
  get striking(): boolean {
    const p = this.phase
    return p === 'windup' || p === 'follow'
  }

  /** Whether a flip may start now: always but while a blow is on its way. */
  get canFlip(): boolean {
    return this.phase !== 'windup'
  }

  /** Strike was pressed (once a press, not while it is held). */
  press(): void {
    this.want = CHAIN.buffer
  }

  /** Staggered, floored, dead, another action: everything is dropped. */
  interrupt(): void {
    this.index = this.before = -1
    this.time = this.want = this.afterFlip = 0
    this.flip = null
    this.spent = false
  }

  /** Another element: a chain under way ends. */
  attune(faction: FactionId): void {
    if (faction === this.faction) return
    this.interrupt()
    this.faction = faction
  }

  /** One tick. `flip`: the flip under way, null for none. The list is the same one every time: read it, do not keep it. */
  step(dt: number, flip: FlipView | null = null): readonly ChainEvent[] {
    this.events.length = 0
    if (!(dt > 0)) return this.events
    this.watchFlip(flip)
    if (this.flip && !this.spent) {
      // (a press anywhere in the flip is kept until the body is round)
      if (this.want > 0 && flip!.turned >= FLIP_CANCEL.turned) this.outOfFlip(this.flip)
      else return this.events
    } else if (this.afterFlip > 0 && this.index < 0) {
      if (this.want > 0) this.outOfFlip(null)
      else if ((this.afterFlip -= dt) <= 0) this.before = -1
    }
    this.run(dt)
    return this.events
  }

  private lastDir: FlipDir = 'back'

  private watchFlip(flip: FlipView | null): void {
    if (!flip) {
      if (this.flip && !this.spent) this.afterFlip = FLIP_CANCEL.after
      this.flip = null
      this.spent = false
      return
    }
    if (this.flip) return
    // a flip takes over from whatever was under way; a strike that had landed is still remembered
    const s = this.strike
    this.before = s && this.index < LAST && this.time >= s.hitAt ? this.index : -1
    if (s && this.time < s.dur) this.events.push({ kind: 'end', index: this.index })
    this.index = -1
    this.flip = this.lastDir = flip.dir
    this.spent = false
    this.afterFlip = 0
  }

  /** `cancelled`: the flip that is still running, null when it had just ended by itself. */
  private outOfFlip(cancelled: FlipDir | null): void {
    if (cancelled) {
      this.spent = true
      this.events.push({ kind: 'flip-cancel', dir: cancelled })
    }
    this.afterFlip = 0
    this.begin(Math.max(FLIP_CANCEL.enter, this.before + 1), FLIP_CANCEL.lead, this.lastDir)
    this.before = -1
  }

  private begin(index: number, at: number, fromFlip: FlipDir | null): void {
    this.index = index
    this.time = at
    this.serial++
    this.want = 0
    this.events.push({ kind: 'strike', index, strike: CHAINS[this.faction][index], fromFlip })
  }

  /** On by `left` seconds, stopping at everything that happens on the way. */
  private run(left: number): void {
    while (left > 1e-9) {
      const s = this.strike
      if (!s) {
        if (this.want <= 0) return
        this.begin(0, 0, null)
        continue
      }
      const last = this.index === LAST
      const done = last ? s.dur + CHAIN.rest : s.linkTo
      if (!last && this.want > 0 && this.time >= s.linkFrom && this.time < s.linkTo) {
        this.begin(this.index + 1, 0, null)
        continue
      }
      // up to the next thing that can happen
      let next = done
      for (const t of [s.hitAt, s.linkFrom, s.dur]) if (t > this.time && t < next) next = t
      const by = Math.min(left, next - this.time)
      const arrives = by === next - this.time
      this.time = arrives ? next : this.time + by
      this.want = Math.max(0, this.want - by)
      left -= by
      if (!arrives) return
      if (next === s.hitAt) this.events.push({ kind: 'hit', index: this.index, strike: s, finisher: last, late: left })
      else if (next === s.dur) this.events.push({ kind: 'end', index: this.index })
      else if (next === done) this.index = -1
    }
  }
}
