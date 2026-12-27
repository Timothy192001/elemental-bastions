// The recovery window between two waves of a raid (pure: no page, no Three, no chance). The raid counts its rest down and
// others say how long it is meant to be; this holds the count, a little before the horns, while what the last wave broke is
// still being put right. It moves seconds only, never makes a rest shorter, and never touches a wave.
import type { Raid } from '../../bases/integration/city-defense/raid.ts'

export const WINDOW = {
  /** The count is held at this many seconds: the horns blow at 6 (`PACE.warn` in `siege-wave-pacing`), and once they have
      been heard the wave comes. */
  hold: 8,
  horns: 6,
  /** Held no longer than this in one rest (s), and no rest is made longer than `longest` by it. */
  most: 12,
  longest: 50,
  /** Good enough to fight on with: shares of the gate's health (crews mend it to 0.75 and no further) and of the hero's. */
  gate: 0.6,
  hero: 0.6,
  /** The count has gone down by more than this since the last look (s): somebody has called the wave. */
  called: 1,
} as const

/** What still wants time, in the order in which it is named. */
export type Reason = 'fires' | 'gate' | 'hero'

export interface Condition {
  /** 0-1 */
  gate: number
  hero: number
  /** buildings alight */
  fires: number
}

/** What of the raid is read, and the one thing that is written: `left`. */
export type Count = Pick<Raid, 'phase' | 'wave' | 'left'>

export function reasonOf(c: Readonly<Condition>): Reason | null {
  if (c.fires > 0) return 'fires'
  if (c.gate < WINDOW.gate) return 'gate'
  return c.hero < WINDOW.hero ? 'hero' : null
}

export class RecoveryDirector {
  /** Why the count stands now; null while it runs. */
  reason: Reason | null = null
  /** seconds held in this rest, and how long it has lasted in all */
  held = 0
  length = 0
  private readonly raid: Count
  private wave = -1
  private last = 0
  /** the hold of this rest is over, or was not wanted */
  spent = false

  constructor(raid: Count) {
    this.raid = raid
  }

  /** Once a frame. Time is the raid's own: while it is paused its count stands by itself, and nothing is counted here.
      'hold' and 'go' are told once each. */
  step(c: Readonly<Condition>): 'hold' | 'go' | null {
    const { raid } = this
    if (raid.phase !== 'rest') {
      this.wave = -1
      return this.go()
    }
    if (raid.wave !== this.wave) {
      this.wave = raid.wave
      this.held = this.length = 0
      this.spent = false
      this.last = raid.left
    }
    const gone = this.last - raid.left
    this.last = raid.left
    // (a longer count is another feature's word on this rest, a much shorter one the player's: neither is time)
    const ran = gone > 0 && gone <= WINDOW.called ? gone : 0
    this.length += ran
    if (this.reason) {
      if (gone > WINDOW.called) return this.go()
      this.held += ran
      const why = this.held < this.room() ? reasonOf(c) : null
      if (!why) return this.go()
      this.reason = why
      this.last = raid.left += ran
      return null
    }
    if (this.spent || raid.left > WINDOW.hold) return null
    this.spent = true
    if (raid.left <= WINDOW.horns || this.room() <= 0) return null
    this.reason = reasonOf(c)
    return this.reason && 'hold'
  }

  /** Seconds this rest may be held in all. */
  private room(): number {
    return Math.min(WINDOW.most, WINDOW.longest - WINDOW.hold - (this.length - this.held))
  }

  private go(): 'go' | null {
    if (!this.reason) return null
    this.reason = null
    return 'go'
  }
}

/** What is said as the count is held. */
export const LINES: Readonly<Record<Reason, { title: string; text: string }>> = {
  fires: { title: 'The road stays quiet', text: 'Time to put the fires out. Call the wave when you are ready.' },
  gate: { title: 'The road stays quiet', text: 'Time to mend the gate. Call the wave when you are ready.' },
  hero: { title: 'The road stays quiet', text: 'Time to catch your breath. Call the wave when you are ready.' },
}
