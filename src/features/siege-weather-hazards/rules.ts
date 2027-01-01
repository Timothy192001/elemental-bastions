// Which weather comes over a siege, when, and what it is worth (pure). Every number of the feature is here.
import { makeRng, type FactionId, type Rng } from '../../bases/core/index.ts'

export type WeatherId = 'squall' | 'ashfall' | 'dust' | 'gusts'
export type Tier = 'low' | 'medium' | 'high'
type V3 = readonly [number, number, number]

/** One of the two kinds of thing in a weather's air. */
export interface Kind {
  color: number
  /** metres a second */
  go: V3
  /** half a card's width, smallest and largest (m) */
  size: readonly [number, number]
  /** this many times as long as wide, along its way; 1: it tumbles instead (`LEAF`: as a leaf) */
  long: number
  /** 0 lit by sun and sky .. 1 shines by itself */
  glow: number
  alpha: number
}

export interface Weather {
  name: string
  /** whose blows it strengthens */
  favours: FactionId
  kinds: readonly [Kind, Kind]
  /** the second kind's share */
  other: number
  /** how far a thing strays from its way (m) */
  sway: number
  /** banks low over the ground: colour, share of cover, half width and height (m) */
  bank: { color: number; alpha: number; size: readonly [number, number] }
}

const LEAF = 1.3

export const WEATHERS: Readonly<Record<WeatherId, Weather>> = {
  squall: {
    name: 'Rain squall', favours: 'tide', other: 0.12, sway: 0,
    kinds: [
      { color: 0xc4d9ea, go: [4.2, -17, 2.6], size: [0.014, 0.022], long: 30, glow: 0.25, alpha: 0.75 },
      { color: 0xdbe8f0, go: [3.4, -6, 2.1], size: [0.03, 0.05], long: 1, glow: 0.15, alpha: 0.5 },
    ],
    bank: { color: 0x8fa3b2, alpha: 0.7, size: [10, 2.6] },
  },
  ashfall: {
    name: 'Ember ashfall', favours: 'flame', other: 0.42, sway: 0.8,
    kinds: [
      { color: 0x8a827b, go: [0.9, -1.1, 0.55], size: [0.05, 0.13], long: 1, glow: 0, alpha: 0.95 },
      { color: 0xff7a26, go: [1.5, 0.8, 0.9], size: [0.05, 0.11], long: 1, glow: 1, alpha: 1 },
    ],
    bank: { color: 0x6b5850, alpha: 0.85, size: [9, 3.2] },
  },
  dust: {
    name: 'Dust storm', favours: 'stone', other: 0.4, sway: 0.5,
    kinds: [
      { color: 0xd9b987, go: [9, -0.4, 5.6], size: [0.02, 0.035], long: 11, glow: 0.1, alpha: 0.8 },
      { color: 0xb89566, go: [5.5, 0.1, 3.4], size: [0.05, 0.1], long: 1, glow: 0.1, alpha: 0.85 },
    ],
    bank: { color: 0xc49a66, alpha: 1.15, size: [11, 4] },
  },
  gusts: {
    name: 'Gale gusts', favours: 'gale', other: 0.55, sway: 1,
    kinds: [
      { color: 0xf1f6f4, go: [13, 0.1, 8], size: [0.012, 0.02], long: 70, glow: 0.3, alpha: 0.4 },
      { color: 0xb7a35a, go: [7, -0.5, 4.4], size: [0.06, 0.12], long: LEAF, glow: 0, alpha: 0.95 },
    ],
    bank: { color: 0xdfe7e4, alpha: 0.25, size: [11, 1.8] },
  },
}
export const WEATHER_IDS = Object.keys(WEATHERS) as WeatherId[]

/** The player's blows while their own weather is over the field: a help, never a handicap for anybody else. */
export const SURGE = 1.12

/** Most small things and banks at a weather's height. `low` is every phone's. A bank is wide: it costs in pixels. */
export const BUDGET: Readonly<Record<Tier, { flakes: number; banks: number }>> = {
  low: { flakes: 320, banks: 6 },
  medium: { flakes: 520, banks: 9 },
  high: { flakes: 800, banks: 12 },
}

/** Seconds of the fight's own time: until the first, how one builds, stays and passes, clear air between two, and called off. */
export const TIMES = { first: 8, build: 4, stay: [22, 30], pass: 5, clear: [10, 16], off: 1.5 } as const

type Phase = 'clear' | 'build' | 'stay' | 'pass' | 'off'

/** Clear, building, there, passing, clear again, each time another weather. All four come before one comes again, and the
 *  player's own is the first or the second of a fight, so that a short one has it too. */
export class SiegeSky {
  phase: Phase = 'clear'
  now: WeatherId = 'squall'
  /** 0 clear .. 1 at its height, eased at both ends */
  level = 0
  /** goes up by one with each weather */
  shifts = 0
  private k = 0
  private left: number = TIMES.first
  private readonly rnd: Rng
  private readonly bag: WeatherId[] = []

  constructor(seed: number, own: FactionId) {
    this.rnd = makeRng(seed)
    this.fill()
    const at = this.bag.findIndex((id) => WEATHERS[id].favours === own)
    const to = this.rnd() < 0.5 ? 0 : 1
    if (at > 1) [this.bag[at], this.bag[to]] = [this.bag[to], this.bag[at]]
  }

  /** What the blows of this faction count for now. */
  surge(faction: FactionId): number {
    return (this.phase === 'build' || this.phase === 'stay') && WEATHERS[this.now].favours === faction ? SURGE : 1
  }

  /** `allowed` false (the fight is decided): what is there blows away, and nothing new comes. True: a weather sets out now. */
  step(dt: number, allowed: boolean): boolean {
    if (!allowed) {
      if (this.phase === 'clear') return false
      this.phase = 'off'
    }
    let began = false
    if (this.phase === 'clear') {
      if ((this.left -= dt) > 0) return false
      if (!this.bag.length) this.fill()
      this.now = this.bag.shift()!
      this.phase = 'build'
      this.shifts++
      began = true
    } else if (this.phase === 'build') {
      this.k += dt / TIMES.build
      if (this.k >= 1) {
        this.phase = 'stay'
        this.left = this.between(TIMES.stay)
      }
    } else if (this.phase === 'stay') {
      if ((this.left -= dt) <= 0) this.phase = 'pass'
    } else {
      this.k -= dt / (this.phase === 'off' ? TIMES.off : TIMES.pass)
      if (this.k <= 0) {
        this.phase = 'clear'
        this.left = this.between(TIMES.clear)
      }
    }
    this.k = Math.min(1, Math.max(0, this.k))
    this.level = this.k * this.k * (3 - 2 * this.k)
    return began
  }

  private fill(): void {
    const { bag, rnd } = this
    bag.push(...WEATHER_IDS)
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      ;[bag[i], bag[j]] = [bag[j], bag[i]]
    }
    // (never the same twice running)
    if (this.shifts && bag[0] === this.now) bag.push(bag.shift()!)
  }

  private between([from, to]: readonly [number, number]): number {
    return from + (to - from) * this.rnd()
  }
}

/** The line the fight's own announcer says as a weather sets out. */
export const lineFor = (id: WeatherId, own: FactionId): string =>
  WEATHERS[id].favours === own ? `${WEATHERS[id].name}! Your blows hit harder.` : `${WEATHERS[id].name} over the field.`

export const tierFrom = (t: unknown): Tier => (t === 'low' || t === 'high' ? t : 'medium')
