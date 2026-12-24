// Keeps this feature from costing a phone its frame rate: slow frames for a while take a tier off what the adapters draw,
// and after the last tier whatever is only pretty. Counts only, never a shader; nothing comes back within one fight. Pure.
import type { Tier } from './types.ts'

export const PACE = {
  /** A frame longer than this (s) is slow; `after` seconds of them (good ones pay back double) cost a tier. */
  slow: 1 / 42,
  /** ... and past the last tier only this counts: a phone held to 30 frames a second (low power) is not in trouble. */
  bad: 1 / 27,
  after: 1.5,
  /** A frame this long is a hitch (a loading picture, a tab come back), not the rate. */
  hitch: 0.25,
  /** Most a phone is given, whatever the game's own tier. */
  phone: 'medium',
} as const

const DOWN: Readonly<Record<Tier, Tier | null>> = { high: 'medium', medium: 'low', low: null }

export class PaceKeeper {
  tier: Tier
  lean = false
  private owed = 0

  constructor(tier: Tier, phone = false) {
    this.tier = phone && tier === 'high' ? PACE.phone : tier
  }

  /** A frame of `dt` real seconds. True: the tier changed. */
  frame(dt: number): boolean {
    if (!(dt > 0) || dt >= PACE.hitch || this.lean) return false
    this.owed = dt > (this.tier === 'low' ? PACE.bad : PACE.slow) ? this.owed + dt : Math.max(0, this.owed - dt * 2)
    if (this.owed < PACE.after) return false
    this.owed = 0
    const next = DOWN[this.tier]
    if (next) this.tier = next
    else this.lean = true
    return true
  }

  /** The game itself went down: never above it. */
  under(tier: Tier): boolean {
    const order: Tier[] = ['low', 'medium', 'high']
    if (order.indexOf(tier) >= order.indexOf(this.tier)) return false
    this.tier = tier
    return true
  }
}
