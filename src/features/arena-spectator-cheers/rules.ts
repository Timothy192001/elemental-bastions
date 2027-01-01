// Pure: what the stands cheer for, how loud, and how a cheer swells and dies down. The longer the player's row of hits, the
// bigger everything is.
import type { ComboCount } from '../../game/combo-count.ts'

export type Cause = 'combo' | 'parry' | 'perfect' | 'finisher' | 'knockout'

export const CHEER = {
  /** how big each is with no row behind it, 0-1 */
  base: { combo: 0.3, parry: 0.36, perfect: 0.55, finisher: 0.45, knockout: 0.9 } as Readonly<Record<Cause, number>>,
  /** what a long row adds, and how many hits get about two thirds of it */
  streak: 0.5,
  hits: 10,
  /** a row is cheered every `every` hits, and from `long` on every `later` */
  every: 4,
  long: 20,
  later: 10,
  /** 1/s a cheer rises with; seconds it is held (and more the bigger), and those a full one takes to die down */
  quick: 7,
  hold: 0.5,
  more: 1.3,
  fall: 2.4,
  /** seconds between two bursts from the upper ring, unless the next is this much bigger */
  gap: 0.45,
  bigger: 0.15,
} as const

/** 0-1: how much a row of `hits` stirs them. */
export const streakShare = (hits: number): number => (hits > 1 ? 1 - Math.exp(-(hits - 1) / CHEER.hits) : 0)

/** 0-1: how big a cheer is. */
export const powerOf = (cause: Cause, hits: number): number => Math.min(1, CHEER.base[cause] + CHEER.streak * streakShare(hits))

/** How many times a row of `hits` has been cheered for its length. */
export const marksIn = (hits: number): number =>
  hits <= CHEER.long ? Math.floor(hits / CHEER.every) : CHEER.long / CHEER.every + Math.floor((hits - CHEER.long) / CHEER.later)

/** Follows the game's own count of the player's hits in a row (src/game/combo-count.ts). */
export class Row {
  /** the row that is on, 0 when there is none */
  hits = 0
  private marks = 0

  /** Once a frame: what there is to cheer for since the last one. */
  read(c: ComboCount): Cause | null {
    if (c.over >= 0) {
      this.clear()
      return null
    }
    if (c.hits === this.hits) return null
    // (fewer than before: the last row ended and this one began between two frames)
    if (c.hits < this.hits) this.marks = 0
    this.hits = c.hits
    const marks = marksIn(c.hits)
    const more = marks > this.marks
    this.marks = marks
    return c.finisher ? 'finisher' : more ? 'combo' : null
  }

  clear(): void {
    this.hits = this.marks = 0
  }
}

/** One cheer over the whole place, 0-1. */
export class Swell {
  level = 0
  private to = 0
  private hold = 0
  private since = 99
  private last = 0

  /** True when the upper ring throws something too. */
  rise(power: number): boolean {
    this.to = Math.max(this.to, power)
    this.hold = Math.max(this.hold, CHEER.hold + CHEER.more * power)
    if (this.since < CHEER.gap && power < this.last + CHEER.bigger) return false
    this.since = 0
    this.last = power
    return true
  }

  update(dt: number): void {
    this.since += dt
    if ((this.hold -= dt) <= 0) {
      this.hold = 0
      this.to = Math.max(0, this.to - dt / CHEER.fall)
    }
    this.level += (this.to - this.level) * (1 - Math.exp(-CHEER.quick * dt))
    if (this.to === 0 && this.level < 0.004) this.level = 0
  }
}
