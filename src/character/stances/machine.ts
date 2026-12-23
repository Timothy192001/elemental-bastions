// What a fighter is doing before and after a fight, as a small state machine. Pure.
//
//   intro:    rest -> gather -> rise -> ready -> release -> rest      gather + rise + ready = 1.5 s exactly
//   victory:  rest -> gather -> rise -> hold  -> release -> rest      hold lasts as long as it is asked to
//
// `weight` says how much of the stance is on the body, `power` how strong its element shows.

import type { StyleId } from '../terms.ts'

export type StanceKind = 'intro' | 'victory'
export type StancePhase = 'rest' | 'wait' | 'gather' | 'rise' | 'ready' | 'hold' | 'release'

export const STANCE = {
  /** the ready stance before a fight (s), from the first movement to the word to begin */
  intro: 1.5,
  /** when each phase begins (s) */
  introAt: { rise: 0.42, ready: 1.0 },
  victoryAt: { rise: 0.4, hold: 1.05 },
  /** a victory between two rounds lasts this long in all */
  victory: 1.9,
  /** seconds to go into it, out of it, and out of it when something else needs the body at once */
  ease: 0.34,
  release: 0.32,
  cut: 0.12,
  /** a winner still busy (landing, finishing a blow) has this long to come to rest first */
  patience: 1.2,
} as const

const smooth = (u: number): number => {
  const k = u < 0 ? 0 : u > 1 ? 1 : u
  return k * k * (3 - 2 * k)
}

export class StanceMachine {
  style: StyleId
  kind: StanceKind = 'intro'
  phase: StancePhase = 'rest'
  /** seconds into the stance (it goes on while it is released: the body never stops dead) */
  t = 0
  weight = 0
  power = 0
  /** seconds until the word, where somebody knows: the ready stance is not over before it, however slow the frames */
  until = 0
  private length = 0
  private delay = 0
  private waited = 0
  private left = 0
  private out = 0
  private from = 0
  private lit = 0

  constructor(style: StyleId) {
    this.style = style
  }

  get active(): boolean {
    return this.phase !== 'rest'
  }

  /** The ready stance. Asked for again while it runs, it runs on. */
  intro(): void {
    if (this.kind === 'intro' && this.active && this.phase !== 'release') return
    this.begin('intro', STANCE.intro, 0)
  }

  /** The victory pose, `delay` seconds from now, for `seconds` (Infinity: until `cancel`). A longer wish wins. */
  victory(seconds: number = STANCE.victory, delay = 0): void {
    if (this.kind === 'victory' && this.active && this.phase !== 'release') {
      this.length = Math.max(this.length, seconds)
      return
    }
    this.begin('victory', seconds, delay)
  }

  /** Let the body go; `now`: something else needs it. */
  cancel(now = false): void {
    if (this.phase === 'rest') return
    if (this.phase === 'wait' || this.weight <= 0) return this.rest()
    const left = now ? STANCE.cut : STANCE.release
    if (this.phase === 'release' && this.left <= left) return
    this.phase = 'release'
    this.out = this.left = left
    this.from = this.weight
    this.lit = this.power
  }

  /** `busy`: the body has something else to do (it moves, strikes, is hit, is in the air). */
  step(dt: number, busy = false): void {
    if (!(dt > 0) || this.phase === 'rest') return
    if (this.phase === 'wait') {
      this.delay -= dt
      if (this.delay > 0) return
      if (busy) {
        this.waited += dt
        if (this.kind === 'intro' || this.waited > STANCE.patience) this.rest()
        return
      }
      this.phase = 'gather'
      this.t = Math.min(dt, -this.delay)
    } else {
      if (busy && this.phase !== 'release') this.cancel(true)
      const word = this.kind === 'intro' && this.phase !== 'release' && this.until > 0 ? Math.max(this.t, this.length - this.until) : Infinity
      this.t = Math.min(this.t + dt, word)
    }
    if (this.phase === 'release') {
      this.left -= dt
      const k = smooth(this.left / this.out)
      this.weight = this.from * k
      this.power = this.lit * k
      if (this.left <= 0) this.rest()
      return
    }
    const at = this.kind === 'intro' ? STANCE.introAt : STANCE.victoryAt
    const full = this.kind === 'intro' ? STANCE.introAt.ready : STANCE.victoryAt.hold
    this.weight = Math.max(this.weight, smooth(this.t / STANCE.ease))
    this.power = Math.max(this.power, smooth((this.t - at.rise * 0.5) / (full - at.rise * 0.5)))
    this.phase = this.t < at.rise ? 'gather' : this.t < full ? 'rise' : this.kind === 'intro' ? 'ready' : 'hold'
    if (this.t >= this.length - 1e-6) this.cancel()
  }

  private begin(kind: StanceKind, seconds: number, delay: number): void {
    this.kind = kind
    this.phase = 'wait'
    this.length = seconds
    this.delay = delay
    this.waited = this.until = 0
    this.t = this.weight = this.power = 0
  }

  private rest(): void {
    this.phase = 'rest'
    this.t = this.weight = this.power = 0
  }
}
