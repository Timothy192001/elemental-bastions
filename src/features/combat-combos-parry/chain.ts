// The three-blow chain and the counter window, as rules (pure: no page, no three.js, nothing allocated in a tick).
//
// The game's chain has five blows (combo.ts): opener, link, two more, finisher. In the modes of this feature the player's
// goes opener, link, FINISHER. It is the game's own machine that steps it: just before the tick in which the link ends,
// the chain is told that it stands at the end of the fourth blow, so what follows is the fifth, with its own clip, reach,
// sound and harm. Nobody else's chain is touched, and no number of a blow is.
//
// A parry opens a window in which the next blow is a counter: it begins as the link, `lead` s in, and the finisher
// follows; whoever parried with two blows done goes straight to the finisher.
import { COMBOS, COMBO_LAST, type ComboState } from '../../game/combo.ts'
import { CLASSES, type ClassId } from '../../game/classes.ts'
import type { ElementId } from '../../game/elements.ts'

export const CHAIN = {
  /** blows in the chain */
  blows: 3,
  /** the blow after which the finisher comes (the link) */
  link: 1,
  /** seconds a heavy press keeps the chain as the game counts it: a heavy after two blows is still the Breaker */
  heavy: 0.3,
} as const

export const COUNTER = {
  /** seconds after a parry in which the next blow is a counter */
  window: 0.9,
  /** how far into its wind-up it begins (s); every blow's wind-up is more than twice this */
  lead: 0.07,
} as const

/** What is read and written of the player's fighter. */
export interface Striker {
  readonly id: number
  readonly role: string
  readonly alive: boolean
  readonly faction: ElementId
  readonly cls: ClassId
  readonly parries: number
  readonly combo: ComboState
}

/** Which of the three a blow of the game's chain is: 1, 2 or 3 (the finisher). */
export const beatOf = (step: number): 1 | 2 | 3 => (step >= COMBO_LAST ? 3 : step > 0 ? 2 : 1)

export class ChainDirector {
  /** the counter window still open (s) */
  open = 0
  /** the blow under way is a counter */
  countering = false
  /** what happened in the last `before`: a parry of the player's */
  parried = false
  /** the element of their last blow (the Harmonist's changes) */
  element: ElementId | null = null
  readonly made = { finishers: 0, parries: 0, counters: 0 }
  private who = -1
  private parries = 0
  private heavy = 0
  private step = -1
  /** the chain as it stood before we wrote to it at rest: put back for a heavy */
  private last = -1
  private grace = 0
  private wrote = false

  reset(): void {
    this.open = this.heavy = this.grace = this.parries = 0
    this.countering = this.parried = this.wrote = false
    this.who = this.step = this.last = -1
    this.element = null
  }

  /** Before the game steps the player's chain by `dt`. `heavy`: the heavy button is down. */
  before(f: Striker, heavy: boolean, dt: number): void {
    const c = f.combo
    if (this.who !== f.id) {
      this.reset()
      this.who = f.id
      this.parries = f.parries
    }
    this.parried = f.parries > this.parries
    this.parries = f.parries
    if (!f.alive) {
      this.open = 0
      this.countering = false
      return
    }
    // a blow has begun since the last tick: the first in an open window is the counter
    if (c.step !== this.step) {
      this.countering = c.step >= 0 && this.open > 0
      if (this.countering) {
        this.open = 0
        this.made.counters++
      }
      if (c.step >= 0) this.wrote = false
      if (c.step === COMBO_LAST) this.made.finishers++
    }
    this.step = c.step
    if (this.parried) {
      this.open = COUNTER.window
      this.made.parries++
    } else if (this.open > 0) this.open = Math.max(0, this.open - dt)
    this.heavy = heavy ? CHAIN.heavy : Math.max(0, this.heavy - dt)

    if (this.heavy > 0) return this.giveBack(c)
    if (c.step >= 0) this.fold(f, dt)
    else this.rest(c)
  }

  /** The link (or what a heavy let through after it) ends in this tick: it ends as the blow before the finisher. */
  private fold(f: Striker, dt: number): void {
    const c = f.combo
    if (c.step < CHAIN.link || c.step >= COMBO_LAST - 1) return
    const hits = COMBOS[this.element ?? f.faction]
    const left = hits[c.step].dur - c.t
    if (left > dt / CLASSES[f.cls].period) return
    this.last = c.step
    this.grace = 1
    this.wrote = true
    c.step = this.step = COMBO_LAST - 1
    c.t = hits[c.step].dur - left
  }

  /** Between blows. */
  private rest(c: ComboState): void {
    const fresh = c.graceT > 0
    const folds = fresh && c.last >= CHAIN.link && c.last < COMBO_LAST - 1
    if (!folds && !this.open) {
      // the window closed unused
      if (this.wrote && !fresh) this.giveBack(c)
      return
    }
    if (!this.wrote) {
      this.last = c.last
      this.grace = fresh ? 1 : 0
      this.wrote = true
    }
    if (folds) c.last = COMBO_LAST - 1
    if (!this.open) return
    if (!fresh) c.last = 0
    c.graceT = Math.max(c.graceT, this.open)
    c.lead = Math.max(c.lead, COUNTER.lead)
  }

  private giveBack(c: ComboState): void {
    if (!this.wrote) return
    this.wrote = false
    if (c.step >= 0) return
    if (c.graceT > 0) {
      c.last = this.last
      if (!this.grace) c.graceT = 0
    }
    if (c.lead === COUNTER.lead) c.lead = 0
  }
}
