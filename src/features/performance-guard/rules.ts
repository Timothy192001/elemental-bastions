// What the guard decides, pure. How far to step down is `frame-budget.ts`'s ladder, the one phones have in a match: down
// after most of a second of late frames, up after six good ones, twice as long after a rise that did not last, and back
// to full sharpness when fewer pixels did not help. Here its steps become a city's own numbers.
import { BUDGET, budgetStep, type Budget } from '../../game/frame-budget.ts'

/** The fewest pixels a CSS pixel: the city's own floor (`PACE.least` in integration/city-details/in-game.ts). */
export const LEAST = 0.7

/** The picture's pixels a CSS pixel on this step: `top` on the first, `LEAST` on the last, between them in proportion. */
export function pixelsFor(b: Budget, top: number): number {
  const steps = BUDGET.steps[b.tier]
  const last = steps[steps.length - 1].res
  const least = Math.min(top, LEAST)
  return least + (top - least) * ((budgetStep(b).res - last) / (1 - last))
}

/** Lets `share` of what it is asked about through, evenly. */
export class Thinner {
  private owed = 0
  pass(share: number): boolean {
    this.owed = Math.min(1, this.owed + share)
    if (this.owed < 0.999) return false
    this.owed = 0
    return true
  }
}

export interface Reading {
  /** who decides: this guard, the match's own governor, or nobody (a quality picked by hand) */
  by: 'guard' | 'match' | 'set'
  /** the quality it stands on */
  tier: string
  step: number
  steps: number
  pixels: number
  /** the sun's shadows are drawn anew every so many frames; 0: this picture has none */
  shadowEvery: number
  particles: number
  /** fewer pixels were no help: this pace is taken as it is */
  capped: boolean
}

const SHORT: Readonly<Record<string, string>> = { medium: 'med' }

/** The readout: two lines short enough for the gap at the end of the QA bar. A star: capped. */
export function readout(r: Reading): string {
  const head = r.by === 'set' ? 'set' : `${r.step}/${r.steps - 1}${r.capped ? '*' : ''}`
  return `${SHORT[r.tier] ?? r.tier} ${head} ${r.pixels.toFixed(2)}x\nsh ${r.shadowEvery ? `1/${r.shadowEvery}` : 'off'} fx ${Math.round(r.particles * 100)}%`
}
