// The Elemental Surge gauge: what fills it, and when it is full. Pure: no DOM, no Three, no clock of its own but `step`.
// It never drains and never fills by itself: blows, parries and flips in a fight are the only way.
import { clamp } from '../../core/index.ts'

export const SURGE_METER = {
  full: 100,
  /** what each thing pays before the bonuses */
  gain: { blow: 4, finisher: 9, parry: 12, perfectParry: 18, flip: 5, flipEvade: 14 },
  /** each blow in a row after the first adds this share, up to `comboMost` */
  combo: 0.05,
  comboMost: 0.5,
  /** each foe a blow meets after the first adds this share, for up to `crowdMost` of them */
  crowd: 0.25,
  crowdMost: 3,
  /** going from one kind of thing (strike, parry, flip) to another within `mixTime` seconds */
  mix: 0.25,
  mixTime: 4,
  /** a plain flip only pays this soon after blows were exchanged, and not again before `flipGap` (s) */
  fightTime: 4,
  flipGap: 1.2,
  /** what comes back when the technique is broken off before its blow */
  refund: 0.6,
} as const

export type SurgeSource = keyof typeof SURGE_METER.gain

const KIND: Readonly<Record<SurgeSource, 'strike' | 'parry' | 'flip'>> = {
  blow: 'strike', finisher: 'strike', parry: 'parry', perfectParry: 'parry', flip: 'flip', flipEvade: 'flip',
}

export interface SurgeDeed {
  /** which blow in a row this is (1 = the first) */
  combo?: number
  /** how many foes it met */
  foes?: number
}

const count = (n: number | undefined): number => (n !== undefined && n > 1 ? n : 1)

export class SurgeMeter {
  private held = 0
  private now = 0
  private lastKind: 'strike' | 'parry' | 'flip' | null = null
  private lastAt = -Infinity
  private foughtAt = -Infinity
  private flippedAt = -Infinity
  /** goes up each time the gauge comes to be full: for a sound, a flash */
  filled = 0

  get value(): number {
    return this.held
  }

  /** 0..1 */
  get share(): number {
    return this.held / SURGE_METER.full
  }

  get ready(): boolean {
    return this.held >= SURGE_METER.full
  }

  step(dt: number): void {
    if (dt > 0) this.now += dt
  }

  /** The player was hit, or blocked: it pays nothing, but it is a fight, so flips count. */
  engage(): void {
    this.foughtAt = this.now
  }

  /** Something the player did; gives back what it paid (0 for a flip with no fight about). */
  add(source: SurgeSource, deed: SurgeDeed = {}): number {
    const m = SURGE_METER
    const kind = KIND[source]
    if (source === 'flip' && (this.now - this.foughtAt > m.fightTime || this.now - this.flippedAt < m.flipGap)) return 0
    if (kind === 'flip') this.flippedAt = this.now
    // (a flip out of a blow's way is a fight; a plain one does not keep itself going)
    if (source !== 'flip') this.foughtAt = this.now
    let k = 1
    if (kind === 'strike') {
      k += Math.min(m.comboMost, (count(deed.combo) - 1) * m.combo)
      k += Math.min(m.crowdMost, count(deed.foes) - 1) * m.crowd
    }
    if (this.lastKind && this.lastKind !== kind && this.now - this.lastAt <= m.mixTime) k += m.mix
    this.lastKind = kind
    this.lastAt = this.now
    return this.put(m.gain[source] * k)
  }

  /** Empties a full gauge. False, and nothing spent, when it is not full. */
  spend(): boolean {
    if (!this.ready) return false
    this.held = 0
    return true
  }

  /** The technique was broken off before it came. */
  refund(share: number = SURGE_METER.refund): void {
    this.put(SURGE_METER.full * clamp(share, 0, 1))
  }

  /** A new match. */
  reset(): void {
    this.held = this.now = 0
    this.lastKind = null
    this.lastAt = this.foughtAt = this.flippedAt = -Infinity
  }

  private put(amount: number): number {
    const was = this.held
    this.held = Math.min(SURGE_METER.full, was + amount)
    if (was < SURGE_METER.full && this.ready) this.filled++
    return this.held - was
  }
}
