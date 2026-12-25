// When a hero's limbs draw their faction behind them, and how it looks (pure: numbers and one small clock).
import type { FactionId } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import type { ChargeView } from '../../game/hold-charge.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')
/** Pieces a curve is drawn in between two places the limb really was. */
export const SMOOTH: Readonly<Record<Tier, number>> = { low: 2, medium: 3, high: 4 }

/** The six things that trail, in the order they are kept. A sheet hangs between two joints; a ribbon turns to the eye. */
export interface Track {
  readonly name: string
  readonly sheet: boolean
  /** m/s, against the body for a blow: below the first it draws nothing, from the second on all it has */
  readonly from: readonly [number, number]
  /** half as wide as this (m) at the limb; a sheet is as wide as its limb is long */
  readonly half: number
  readonly alpha: number
}
const HAND: Omit<Track, 'name'> = { sheet: false, from: [2.2, 5.5], half: 0.105, alpha: 1 }
const FORE: Omit<Track, 'name'> = { sheet: true, from: [1.8, 4.8], half: 0, alpha: 0.5 }
const FOOT: Omit<Track, 'name'> = { sheet: false, from: [2.8, 6.5], half: 0.12, alpha: 1 }
export const TRACKS: readonly Track[] = [
  { name: 'handL', ...HAND }, { name: 'handR', ...HAND },
  { name: 'foreL', ...FORE }, { name: 'foreR', ...FORE },
  { name: 'footL', ...FOOT }, { name: 'footR', ...FOOT },
]

export interface Style {
  /** which look the shader paints */
  readonly look: number
  /** seconds until it is gone */
  readonly life: number
  /** times as wide at its end as at the limb, before it tapers off */
  readonly spread: number
  /** m/s it goes up once it is left behind (embers rise, dust and water sink) */
  readonly rise: number
  /** how far it winds round its own way, in half widths */
  readonly wind: number
}
export const STYLES: Readonly<Record<FactionId, Style>> = {
  flame: { look: 0, life: 0.3, spread: 1.5, rise: 0.55, wind: 0.25 },
  tide: { look: 1, life: 0.32, spread: 1.15, rise: -0.35, wind: 0 },
  stone: { look: 2, life: 0.3, spread: 1.9, rise: -0.6, wind: 0 },
  gale: { look: 3, life: 0.32, spread: 2.1, rise: 0.1, wind: 0.8 },
}
export const LONGEST_LIFE = 0.32

export const WATCH = {
  /** a throw is one tick in the state: the limbs trail until this long after it goes off (s) */
  after: 0.4,
  /** a charge is full after this (s), and gives the blow that lets it go this much more */
  full: 0.7,
  more: 0.5,
  /** how long what was charged is remembered once the button is let go (s) */
  keep: 0.25,
  /** gathering a charge, the limbs show this share of a blow */
  gather: 0.6,
  /** a dodge or dash draws lighter than a blow */
  evade: 0.6,
  /** both come and go this fast (1/s) */
  ease: 34,
  /** with Reduce motion */
  calm: { life: 0.6, alpha: 0.55 },
} as const

type Seen = Pick<CaptainState, 'alive' | 'stunned' | 'staggered' | 'downT' | 'comboStep' | 'bend' | 'cast' | 'castLead' | 'charging' | 'pounding' | 'dodging' | 'dashT' | 'sliding'>

type Held = Pick<ChargeView, 'on' | 'level' | 'throws' | 'thrown' | 'blows'>

/** Reads from the body's state whether a blow or a dodge is under way. */
export class StrikeWatch {
  /** 0 none, 1 a blow, up to `1 + WATCH.more` for one that was charged */
  strike = 0
  /** 0 or `WATCH.evade` */
  evade = 0
  /** how full the charge is, 0-1 */
  charge = 0
  private cast = 0
  private kept = 0
  private power = 0
  /** charged throws and their blows seen so far; -1: not looked yet */
  private told = -1

  /** `held`: what a held move's button has gathered. The body's state does not know of it. */
  update(dt: number, s: Seen, held?: Held): void {
    const told = held ? held.throws + held.blows : -1
    const thrown = told > this.told && this.told >= 0
    this.told = told
    if (!s.alive || s.stunned || s.staggered || s.downT >= 0) return this.reset()
    if (s.charging || held?.on) {
      this.charge = held?.on ? held.level : Math.min(1, this.charge + dt / WATCH.full)
      this.kept = WATCH.keep
      this.power = this.charge
    } else {
      this.charge = 0
      this.kept -= dt
    }
    this.cast = s.cast ? s.castLead + WATCH.after : Math.max(0, this.cast - dt)
    if (held && thrown) {
      this.cast = Math.max(this.cast, WATCH.after)
      this.kept = WATCH.keep
      this.power = held.thrown
    }
    const blow = s.comboStep >= 0 || s.bend !== null || s.pounding || this.cast > 0
    // (the charge stays with the blow it went into, to its end)
    if (blow) this.kept = Math.max(this.kept, dt)
    else if (this.kept <= 0) this.power = 0
    this.strike = blow ? 1 + WATCH.more * this.power : this.charge > 0 ? WATCH.gather : 0
    this.evade = s.dodging || s.dashT >= 0 || s.sliding ? WATCH.evade : 0
  }

  reset(): void {
    this.strike = this.evade = this.charge = this.cast = this.kept = this.power = 0
  }
}

/** 0 at `lo` and slower, 1 at `hi` and faster. */
export function gate(speed: number, [lo, hi]: readonly [number, number]): number {
  const t = Math.min(1, Math.max(0, (speed - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

const FACTION: Readonly<Record<ElementId, FactionId>> = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }
/** The fighter who has all four wears the one in use on the body (`harmEl`); everybody else has their own. */
export const factionOf = (own: ElementId, worn: unknown): FactionId => FACTION[worn as ElementId] ?? FACTION[own]
