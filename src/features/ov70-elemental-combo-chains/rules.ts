// Short chains of casts (pure): every number, who counts, and when a cast is in time. A chain is three different attack moves,
// each asked for just as the one before lets go of the body. The second goes off stronger, the third is the finisher.
import type { ChargeElement } from '../../game/hold-charge.ts'

export const CHAIN = {
  /** casts in a chain; the last is the finisher */
  length: 3,
  /** a press counts from so long before the move lets go (s) ... */
  early: 0.18,
  /** ... until so long after it (s) */
  late: 0.45,
  /** the ring begins to close so long before the move lets go (s) */
  lead: 0.5,
  /** a press in time waits at most so long for its move to come out (s): a held button charges meanwhile */
  wait: 2.2,
} as const

export interface Reward {
  /** how much of a full charge the finisher gets on top, and the second cast (hold-charge.ts `boostOf`: size, damage, push) */
  readonly finisher: number
  readonly second: number
  /** stamina given back by the finisher, and by the second cast */
  readonly breath: number
  readonly sip: number
  /** the finisher takes this share off what is left of the first cast's cool-down */
  readonly cool: number
}
/** Flame hits hardest, Tide gets most breath back, Gale has its first move again soonest, Stone lies between them. */
export const REWARDS: Readonly<Record<ChargeElement, Reward>> = {
  stone: { finisher: 0.36, second: 0.16, breath: 14, sip: 5, cool: 0.35 },
  flame: { finisher: 0.42, second: 0.18, breath: 10, sip: 4, cool: 0.3 },
  tide: { finisher: 0.32, second: 0.14, breath: 20, sip: 8, cool: 0.3 },
  gale: { finisher: 0.32, second: 0.14, breath: 10, sip: 4, cool: 0.6 },
}

/** What answers a blow or gets out of the way: such a move neither links nor counts as a press. */
const ANSWERS = /^(?:dodge|break-free)$|-(?:wall|block|shield|glide|deflect)$/
/** A move that rides something carries this mark. */
const RIDES = 'ride'

export function isAttack(id: string, marks: readonly (readonly [string, number])[]): boolean {
  if (ANSWERS.test(id)) return false
  for (let i = 0; i < marks.length; i++) if (marks[i][0] === RIDES) return false
  return true
}

/** 'open': the first cast of a chain; 'link': the second; 'finish': the third. */
export type Step = 'open' | 'link' | 'finish'

/** No press yet. */
const NONE = 99

/** The clock of one chain. Told once a tick; keeps no lists and makes nothing. */
export class CastChain {
  /** casts in the chain so far: 0..2 (the third ends it) */
  count = 0
  first = ''
  second = ''
  /** seconds since the move under way let go; below 0: until it does */
  at = 0
  open = false
  /** when the first press for the next cast came, on the clock of `at` */
  asked = NONE
  /** seconds a press in time has been waiting */
  private waited = 0

  reset(): void {
    this.count = this.at = this.waited = 0
    this.first = this.second = ''
    this.open = false
    this.asked = NONE
  }

  /** The first press came too soon: this chain will not go on. */
  get hurried(): boolean {
    return this.asked < -CHAIN.early
  }

  /** A press is in time now, or one that was still waits for its move. */
  get ripe(): boolean {
    return this.count > 0 && !this.hurried && this.at >= -CHAIN.early && this.at <= CHAIN.late
  }

  /**
   * A tick in which no attack began. `left`: seconds the move under way still has the body (0: it has let go); `press`: a
   * button for another attack is down, or its press waits.
   */
  step(dt: number, left: number, press: boolean): void {
    if (!this.count) return
    if (left > 0) {
      // (it had let go already and flows on into its follow-up: the clock starts over)
      if (this.open) this.asked = NONE
      this.open = false
      this.at = -left
    } else if (!this.open) {
      this.open = true
      this.at = 0
    } else if (press && this.asked !== NONE && !this.hurried) {
      // (the clock stands still while a press in time waits: a held button takes its time to charge)
      if ((this.waited += dt) > CHAIN.wait) return this.reset()
    } else this.at += dt
    if (this.at > CHAIN.late) return this.reset()
    if (press) {
      if (this.asked === NONE) this.asked = this.at
    } else if (!this.hurried) {
      // (in time, but nothing came of it: no breath, or the button was let go of; it may be tried again)
      this.asked = NONE
      this.waited = 0
    }
  }

  /** An attack begins. (A press that nobody saw was made in this very tick.) */
  cast(id: string): Step {
    const { count, first, second } = this
    const timed = count > 0 && !this.hurried && this.at >= -CHAIN.early && id !== first && id !== second
    this.reset()
    if (timed && count + 1 >= CHAIN.length) return 'finish'
    this.count = timed ? count + 1 : 1
    this.first = timed ? first : id
    this.second = timed ? id : ''
    this.at = -NONE
    return timed ? 'link' : 'open'
  }
}
