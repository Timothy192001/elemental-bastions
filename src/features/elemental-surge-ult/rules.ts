// The surge in numbers (pure): what fills it, when it goes off, and what each faction's finisher is.
import type { FactionId } from '../../bases/core/index.ts'

/** The matches it is in. Trial 2 has a gauge of its own (combat-siege), so ours stays out of it. */
export const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'siege', 'depth', 'assault'])

export const SURGE = {
  full: 100,
  /** a blow that is the second or a later one in a row; the last one of a chain; a parry */
  link: 5,
  last: 10,
  parry: 14,
  /** blows closer together than this are one (s): a stream or a crowd does not fill it at once */
  gap: 0.12,
  /** a move let go at this much of its charge or more takes a full surge along */
  release: 0.97,
} as const

export class Surge {
  value = 0
  private wait = 0

  get share(): number { return this.value / SURGE.full }
  get full(): boolean { return this.value >= SURGE.full }

  step(dt: number): void {
    this.wait = Math.max(0, this.wait - dt)
  }

  /** A blow of the player's landed, the `hits`-th in a row. One alone is no combo. */
  landed(hits: number, last: boolean): void {
    if (hits < 2 || this.wait > 0) return
    this.wait = SURGE.gap
    this.add(last ? SURGE.last : SURGE.link)
  }

  parried(): void {
    this.add(SURGE.parry)
  }

  /** A charged move goes off: true, and all of it spent, when the finisher goes with it. */
  release(level: number): boolean {
    if (!this.full || level < SURGE.release) return false
    this.value = 0
    return true
  }

  clear(): void {
    this.value = this.wait = 0
  }

  private add(n: number): void {
    this.value = Math.min(SURGE.full, this.value + n)
  }
}

export interface FinisherDef {
  readonly name: string
  /** whose reach, timing and share of the blow it has (elemental-ultimate-surge) */
  readonly like: FactionId
  /** it opens under the foe, no further off than this (m); 0: round the hero */
  readonly out: number
}

export const FINISHERS: Readonly<Record<FactionId, FinisherDef>> = {
  // (a whirlpool draws in and flings out as the whirlwind does)
  tide: { name: 'Maelstrom', like: 'gale', out: 7 },
  stone: { name: 'Quake', like: 'stone', out: 0 },
  flame: { name: 'Nova', like: 'flame', out: 0 },
  gale: { name: 'Cyclone', like: 'gale', out: 0 },
}

export const FINISHER = {
  /** seconds the power is drawn in before the blow */
  gather: 0.4,
  /** health one of the module's "blows" is worth: 34 to 40 in all */
  blow: 8,
  /** while it draws in: so often (s), so much health, so hard (m/s) */
  every: 0.24,
  drag: 1.2,
  pull: 5,
  /** its own hits fill nothing, nor do they this long after it (s) */
  after: 0.4,
} as const
