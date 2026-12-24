// Reads bounty progress out of what the game already tells (pure). `SiegeBountyWatch` hears the events of a base siege
// (`Stage3.hear`), `MatchBountyWatch` samples the running counts of any match (`progression.frame` takes the same).
import { StyleWatch, type MatchSample } from '../../../progression/rules.ts'
import type { FactionId } from '../../core/index.ts'
import type { SiegeSide } from '../../siege/core/index.ts'
import type { BountyMetric } from './bountyGenerator.ts'
import type { BountyReport } from './bountyRules.ts'

/** Seconds a blow may come after the flip and still be its counter. */
export const FLIP_COUNTER = 1.5

/** One of the siege's events, as `Stage3` hears it. */
export interface SiegeHappened {
  from: string
  e: { type: string; kind?: unknown }
}

export class SiegeBountyWatch {
  private readonly side: SiegeSide
  private readonly factions: readonly FactionId[]
  private over = false

  /** `side`: the player's. */
  constructor(o: { side: SiegeSide; attacker: FactionId; defender: FactionId }) {
    this.side = o.side
    this.factions = [o.attacker, o.defender]
  }

  hear({ from, e }: SiegeHappened): BountyReport[] {
    if (this.over) return []
    const one = (metric: BountyMetric): BountyReport => ({ metric, n: 1, factions: this.factions })
    if (from === 'champion') return e.type === 'fell' && e.kind !== this.side ? [one('champions-felled')] : []
    if (this.side === 'defender') {
      if (from === 'turrets' && e.type === 'hit') return [one('cannon-hits')]
      if (from === 'shield' && e.type === 'hit') return [one('shield-hits')]
      return from === 'traps' && e.type === 'triggered' ? [one('traps-sprung')] : []
    }
    // (turrets of the wall, and those of the plaza and the Citadel)
    if ((from === 'siege' || from === 'inner') && e.type === 'turret-down') return [one('turrets-razed')]
    return from === 'walls' && e.type === 'breach' ? [one('breaches')] : []
  }

  /** The siege is over; only the first call counts. */
  finish(won: boolean): BountyReport[] {
    if (this.over) return []
    this.over = true
    if (!won) return []
    const win: BountyReport = { metric: 'sieges-won', n: 1, factions: this.factions }
    return this.side === 'defender' ? [win, { ...win, metric: 'sieges-held' }] : [win]
  }
}

export class MatchBountyWatch {
  private readonly style: StyleWatch
  private last: MatchSample
  /** Seconds left to counter out of the last flip. */
  private flip = 0

  /** `from`: the counts as the match begins (some run on from the last one). */
  constructor(from: MatchSample) {
    this.style = new StyleWatch(from)
    this.last = { ...from }
  }

  /** Once a frame. `dt` in seconds, 0 while the match is paused. */
  step(dt: number, s: MatchSample): BountyReport[] {
    const { last } = this
    const { guards, combos } = this.style.tally.style
    this.style.step(s)
    const out: BountyReport[] = []
    const add = (metric: BountyMetric, n: number): void => {
      if (n > 0) out.push({ metric, n })
    }
    add('guards', this.style.tally.style.guards - guards)
    add('combos', this.style.tally.style.combos - combos)
    add('kills', s.kills - last.kills)
    this.flip = Math.max(0, this.flip - dt)
    if (s.flips > last.flips) this.flip = FLIP_COUNTER
    // (a new row starts its count again, perhaps at the very number the last one ended on)
    const landed = s.rowOn && s.hits > 0 && (!last.rowOn || s.hits !== last.hits)
    if (landed && this.flip > 0) {
      this.flip = 0
      add('flip-counters', 1)
    }
    this.last = { ...s }
    return out
  }
}
