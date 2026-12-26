// The timed dodge in numbers (pure): when a dodge counts as timed, and what the counter after it is worth.

/** The Arena's three sizes (all of them 'duel'), the Trial, and the sieges. Trial 2 has rules of its own and is left alone. */
export const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'siege', 'depth', 'assault'])

export const TIMING = {
  /** the blow must come in within this of the press (s) */
  window: 0.22,
  /** a dodge pressed sooner than this after one that slipped nothing is mashing: it is not read at all (s) */
  mash: 1.3,
  /** somebody whose blow is on its way threatens from their reach and this much more (m); a great blow from this far */
  near: 1.5,
  far: 5,
  /** ... and only when they face the player about this much (cosine) */
  facing: 0.2,
} as const

export const COUNTER = {
  /** seconds the counter stands open */
  time: 1.5,
  /** what the answer hits for */
  damage: 1.4,
  /** the first blow that lands takes it; whatever else belongs to that blow or move lands within this (s) */
  tail: 0.25,
} as const

/** Reads the player's dodges: was one pressed just before a blow would have landed? */
export class TimedDodge {
  /** seconds since the last press */
  private age = 99
  private open = false
  private clean = true

  /** True while a blow slipped now would count. */
  get reading(): boolean {
    return this.open
  }

  press(): void {
    this.open = this.clean || this.age >= TIMING.mash
    this.age = 0
    this.clean = false
  }

  step(dt: number): void {
    this.age += dt
    if (this.age > TIMING.window + 1e-6) this.open = false
  }

  /** The dodge came too late: the blow landed. Whoever is struck was dodging a blow, not mashing: the next one is read. */
  struck(): void {
    if (this.open) this.clean = true
    this.open = false
  }

  /** A blow went past. True once a dodge, and only if it was timed. */
  slipped(): boolean {
    if (!this.open) return false
    this.open = false
    this.clean = true
    return true
  }

  clear(): void {
    this.age = 99
    this.open = false
    this.clean = true
  }
}

/** The counter: open for a while, and gone with the blow that uses it. */
export class Counter {
  private left = 0
  private tail = 0

  get on(): boolean {
    return this.left > 0
  }

  /** 1 as it opens .. 0 as it closes. */
  get share(): number {
    return Math.max(0, this.left / COUNTER.time)
  }

  get seconds(): number {
    return this.left
  }

  open(): void {
    this.left = COUNTER.time
    this.tail = 0
  }

  /** A blow of the player's landed. True for the one that takes the counter. */
  landed(): boolean {
    if (!this.on || this.tail > 0) return false
    this.left = this.tail = COUNTER.tail
    return true
  }

  /** True in the step it closes. */
  step(dt: number): boolean {
    if (!this.on) return false
    this.left = this.left - dt > 1e-6 ? this.left - dt : 0
    if (this.on) return false
    this.tail = 0
    return true
  }

  clear(): void {
    this.left = this.tail = 0
  }
}
