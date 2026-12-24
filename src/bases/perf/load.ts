// What a siege gives up when its script takes too long. Pure.
//
// frame-budget.ts answers a slow graphics chip: fewer particles, fewer pixels. It cannot help a slow processor, and says so
// (its `capped`). A siege's hundreds of soldiers are the processor's work, so this watches script time alone: each step
// runs the rules and the far units less often. Nothing here compiles a shader or changes what stands close to the camera.

export interface LoadStep {
  /** share of the tier's rule steps a second */
  hz: number
  /** far units wait this many times as long between updates */
  slower: number
  /** share of the tier's near-level soldiers */
  near: number
}

export const LOAD = {
  steps: [
    { hz: 1, slower: 1, near: 1 },
    { hz: 1, slower: 1.6, near: 0.75 },
    { hz: 0.67, slower: 2.2, near: 0.5 },
    { hz: 0.5, slower: 3, near: 0.35 },
  ] as readonly LoadStep[],
  /** time constant of the script time's average (s) */
  smooth: 0.35,
  /** a step down after this long over the limit (s) */
  downFor: 0.5,
  /** a step up after this long under this share of it; the wait doubles each time a rise falls back within `probe` s */
  under: 0.6,
  upFor: 4,
  probe: 6,
  upMost: 64,
  /** one stall is not a slow phone (ms) */
  longest: 40,
} as const

export class SiegeLoad {
  step = 0
  /** average script time (ms) */
  ms = 0
  private over = 0
  private under = 0
  private upWait: number = LOAD.upFor
  private sinceRise = Infinity

  get now(): LoadStep {
    return LOAD.steps[this.step]
  }

  /** One frame: `dt` s long, `ms` of it the siege's script. True when the step changed. */
  frame(dt: number, ms: number, limit: number): boolean {
    if (!(dt > 0) || !(ms >= 0)) return false
    const t = Math.min(dt, 0.1)
    this.ms += (Math.min(ms, LOAD.longest) - this.ms) * (1 - Math.exp(-t / LOAD.smooth))
    this.sinceRise += t
    this.over = this.ms > limit ? this.over + t : 0
    this.under = this.ms < limit * LOAD.under ? this.under + t : 0
    if (this.over >= LOAD.downFor && this.step < LOAD.steps.length - 1) {
      if (this.sinceRise < LOAD.probe) this.upWait = Math.min(LOAD.upMost, this.upWait * 2)
      this.step++
      this.over = this.under = 0
      this.sinceRise = Infinity
      return true
    }
    if (this.under >= this.upWait && this.step > 0) {
      this.step--
      this.over = this.under = this.sinceRise = 0
      return true
    }
    return false
  }

  reset(): void {
    this.step = this.ms = this.over = this.under = 0
    this.upWait = LOAD.upFor
    this.sinceRise = Infinity
  }
}
