// Watches frame times and names a quality tier. Pure, and nothing is allocated per frame. It changes one tier at a time,
// late rather than often: a rise that did not last makes the next try wait twice as long, and where a lower tier does
// not make frames any shorter (a phone in low power mode shows 30 a second whatever is drawn) it goes back up and stays.
import { CITY_TIERS, type CityTier } from './tiers.ts'

export const BUDGET = {
  /** time constants of the two averages (s) */
  fast: 0.15,
  slow: 0.8,
  /** a tier down when both averages are over the goal by this factor for this long (s) */
  over: 1.2,
  downFor: 1.2,
  /** a tier up when frames are within this factor for this long (s) */
  under: 1.08,
  upFor: 10,
  upMost: 320,
  /** a rise that falls back within this long did not last (s) */
  probe: 12,
  /** not judged after the start and after each change (s): the ranges are still easing */
  settle: 1.5,
  /** at the lowest tier this long (s) with frames still this share of what they were at the top: the tier is not it */
  judge: 3,
  noGain: 0.92,
  /** ... then the pace reached is the goal for this long (s), twice as long each time */
  accept: 60,
  acceptMost: 960,
  /** a longer frame (s) is a load or a hidden tab, not a slow device */
  stall: 0.25,
} as const

export interface FrameBudgetOptions {
  /** where it starts ('medium') */
  start?: CityTier
  /** never better, never worse than these ('high', 'mobile') */
  best?: CityTier
  worst?: CityTier
  /** frames a second wanted (60) */
  fps?: number
}

/** A sensible start for this device: a touch phone begins at `mobile` and never goes over `medium`. */
export function deviceBudget(): FrameBudgetOptions {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  return touch ? { start: 'mobile', best: 'medium' } : { start: 'medium', best: 'high' }
}

export type TierListener = (tier: CityTier, was: CityTier) => void

export class FrameBudgetMonitor {
  private readonly best: number
  private readonly worst: number
  private readonly wanted: number
  private readonly listeners = new Set<TierListener>()
  private at: number
  private goal: number
  private fastT: number
  private slowT: number
  private rest: number = BUDGET.settle
  private overFor = 0
  private underFor = 0
  private sinceRise = Infinity
  private upWait: number = BUDGET.upFor
  /** The way down: from which tier and at what frame time it began (0: none under way). */
  private top = 0
  private from = 0
  private accepted = 0
  private acceptFor: number = BUDGET.accept
  private locked = false

  constructor(o: FrameBudgetOptions = {}) {
    this.best = CITY_TIERS.indexOf(o.best ?? 'high')
    this.worst = Math.max(this.best, CITY_TIERS.indexOf(o.worst ?? 'mobile'))
    this.at = Math.min(this.worst, Math.max(this.best, CITY_TIERS.indexOf(o.start ?? 'medium')))
    this.wanted = this.goal = this.fastT = this.slowT = 1 / (o.fps ?? 60)
  }

  get tier(): CityTier {
    return CITY_TIERS[this.at]
  }

  /** Smoothed frames a second. */
  get fps(): number {
    return 1 / this.slowT
  }

  /** Told of each change; the answer stops that. */
  onChange(f: TierListener): () => void {
    this.listeners.add(f)
    return () => void this.listeners.delete(f)
  }

  /** A tier picked by hand (a setting): it stays until `lock(null)`. */
  lock(tier: CityTier | null): void {
    this.locked = tier !== null
    this.goal = this.wanted
    this.accepted = this.from = 0
    this.settle()
    if (tier) this.go(CITY_TIERS.indexOf(tier))
    else this.go(Math.min(this.worst, Math.max(this.best, this.at)))
  }

  /** Forget the frames so far: after a load, or when a menu that covered the city closes. */
  settle(seconds: number = BUDGET.settle): void {
    this.rest = seconds
    this.fastT = this.slowT = this.goal
    this.overFor = this.underFor = 0
  }

  /** Once a frame: its whole time in seconds, not clamped. Returns the tier. */
  frame(dt: number): CityTier {
    if (!(dt > 0) || dt === Infinity) return this.tier
    if (dt > BUDGET.stall) {
      this.settle()
      return this.tier
    }
    this.sinceRise += dt
    if (this.accepted > 0 && (this.accepted -= dt) <= 0) this.goal = this.wanted // (try for the full pace again)
    if (this.rest > 0) {
      this.rest -= dt
      return this.tier
    }
    this.fastT += (dt - this.fastT) * (1 - Math.exp(-dt / BUDGET.fast))
    this.slowT += (dt - this.slowT) * (1 - Math.exp(-dt / BUDGET.slow))
    if (this.locked) return this.tier
    const late = this.goal * BUDGET.over
    this.overFor = this.slowT > late && this.fastT > late ? this.overFor + dt : 0
    this.underFor = this.slowT < this.goal * BUDGET.under ? this.underFor + dt : 0

    if (this.at < this.worst) {
      if (this.overFor >= BUDGET.downFor) {
        if (this.from === 0) {
          this.from = this.slowT
          this.top = this.at
        }
        if (this.sinceRise < BUDGET.probe) this.upWait = Math.min(BUDGET.upMost, this.upWait * 2)
        this.sinceRise = Infinity
        this.settle()
        this.go(this.at + 1)
        return this.tier
      }
    } else if (this.from > 0 && this.overFor >= BUDGET.judge) {
      const pace = this.slowT
      if (pace > this.from * BUDGET.noGain) {
        this.goal = pace
        this.accepted = this.acceptFor
        this.acceptFor = Math.min(BUDGET.acceptMost, this.acceptFor * 2)
        this.from = 0
        this.settle()
        this.go(this.top)
        return this.tier
      }
    }
    // (while a slower pace is accepted there is no sign that a better tier would be paid for)
    if (this.at > this.best && this.accepted <= 0 && this.underFor >= this.upWait) {
      this.sinceRise = this.from = 0
      this.settle()
      this.go(this.at - 1)
    }
    return this.tier
  }

  private go(to: number): void {
    if (to === this.at) return
    const was = this.tier
    this.at = to
    for (const f of this.listeners) f(this.tier, was)
  }
}
