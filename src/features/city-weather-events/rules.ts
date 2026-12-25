// Every number of the weather, and when it comes and goes (pure). Colours are the tokens' own (src/art/faction-tokens.ts).
import { FACTION_TOKENS, type Hex } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId, type Rng } from '../../bases/core/index.ts'

export type WeatherQuality = 'low' | 'medium' | 'high'

/** Most flakes and veils there are at the height of an event. `low` is for phones. A veil is wide, so it costs in pixels. */
export const BUDGET: Readonly<Record<WeatherQuality, { flakes: number; veils: number }>> = {
  low: { flakes: 260, veils: 7 },
  medium: { flakes: 480, veils: 10 },
  high: { flakes: 800, veils: 14 },
}

/** With Reduce motion: this share of it, this much slower, and no gusts. */
export const CALM = { share: 0.35, pace: 0.4 } as const

/** The air that goes along with the camera, in which flakes and veils live (m): `wide` each way, `high`, and its middle this
 *  far `ahead` of the camera. Few of them are behind one's back, so a small number still fills the picture. */
export const AIR = { flakes: { wide: 24, high: 9, ahead: 8 }, veils: { wide: 46, high: 1, ahead: 17 } } as const

export type FlakeShape = 'ash' | 'snow' | 'mote' | 'leaf'
type V3 = readonly [number, number, number]

/** One of the two kinds of flake a city's weather is made of. */
export interface Kind {
  color: Hex
  /** metres a second */
  go: V3
  /** half a card's width, smallest and largest (m) */
  size: readonly [number, number]
  /** 0 lit by sun and sky .. 1 shines by itself */
  glow: number
}

/** A mood the weather can come in. `other`: the share of the second kind; `veil`, `wind`: how thick and how strong. */
export interface Mood {
  name: string
  other: number
  veil: number
  wind: number
}

export interface Look {
  shape: FlakeShape
  kinds: readonly [Kind, Kind]
  /** how far a flake strays from its way (m) */
  sway: number
  alpha: number
  /** what hangs over the ground: colour, share of cover, half width and height (m) */
  veil: { color: Hex; alpha: number; size: readonly [number, number] }
  moods: readonly [Mood, Mood]
}

const T = FACTION_TOKENS
export const LOOKS: Readonly<Record<FactionId, Look>> = {
  flame: {
    shape: 'ash', sway: 0.8, alpha: 0.95,
    kinds: [
      { color: T.flame.day.lighting.hemisphere.sky, go: [0.7, -0.75, 0.4], size: [0.05, 0.13], glow: 0 },
      { color: T.flame.materials.glow.emissive, go: [1.0, 0.7, 0.55], size: [0.05, 0.11], glow: 1 },
    ],
    veil: { color: T.flame.materials.ground.albedo, alpha: 0.85, size: [9, 3] },
    moods: [{ name: 'ashfall', other: 0.16, veil: 1, wind: 1 }, { name: 'ember wind', other: 0.55, veil: 0.6, wind: 1.7 }],
  },
  tide: {
    shape: 'snow', sway: 0.6, alpha: 0.95,
    kinds: [
      { color: T.tide.details.weathering, go: [1.1, -1.35, 0.7], size: [0.04, 0.09], glow: 0.2 },
      { color: T.tide.details.weathering, go: [0.8, -0.85, 0.5], size: [0.08, 0.14], glow: 0.2 },
    ],
    veil: { color: T.tide.day.sky.horizon, alpha: 0.75, size: [10, 2.4] },
    moods: [{ name: 'snowfall', other: 0.3, veil: 0.55, wind: 1.2 }, { name: 'sea mist', other: 0.6, veil: 1.3, wind: 0.6 }],
  },
  stone: {
    shape: 'mote', sway: 1.1, alpha: 0.9,
    kinds: [
      { color: T.stone.day.sky.horizon, go: [0.55, 0.03, 0.3], size: [0.05, 0.12], glow: 0.8 },
      { color: T.stone.materials.trim.albedo, go: [1.2, -0.12, 0.7], size: [0.03, 0.06], glow: 0 },
    ],
    veil: { color: T.stone.day.fog.color, alpha: 0.7, size: [10, 2.8] },
    moods: [{ name: 'golden motes', other: 0.12, veil: 0.7, wind: 0.7 }, { name: 'dust wind', other: 0.5, veil: 1.25, wind: 2 }],
  },
  gale: {
    shape: 'leaf', sway: 1.2, alpha: 1,
    kinds: [
      { color: T.gale.materials.glow.albedo, go: [3.2, -0.45, 1.9], size: [0.07, 0.13], glow: 0.08 },
      { color: T.gale.materials.trim.albedo, go: [4.2, -0.6, 2.5], size: [0.09, 0.17], glow: 0 },
    ],
    veil: { color: T.gale.day.sky.horizon, alpha: 0.4, size: [10, 2] },
    moods: [{ name: 'petal drift', other: 0.2, veil: 0.6, wind: 0.8 }, { name: 'leaf gale', other: 0.7, veil: 1, wind: 1.5 }],
  },
}

// ---- when

/** Seconds: clear air between two events, the first wait of a visit, how one builds, stays and passes, and is called off. */
export const TIMES = { clear: [40, 80], first: 10, build: 9, stay: [30, 50], pass: 12, off: 1.5 } as const

type Phase = 'clear' | 'build' | 'stay' | 'pass' | 'off'

/** The weather's clock: clear, building, there, passing, clear again. The city's own time drives it, so it waits while the
 *  city does. `allowed` false (switched off, or a raid) lets what is there blow away and starts nothing. */
export class WeatherClock {
  phase: Phase = 'clear'
  mood: 0 | 1 = 0
  /** 0 clear .. 1 at its height, eased at both ends */
  level = 0
  /** goes up by one with each event */
  events = 0
  private k = 0
  private left: number = TIMES.first
  private readonly rnd: Rng

  constructor(seed: number) {
    this.rnd = makeRng(seed)
    this.mood = this.rnd() < 0.5 ? 0 : 1
  }

  /** The next event sets out now, if the air is clear. */
  hasten(): void {
    if (this.phase === 'clear') this.left = 0
    else if (this.phase === 'off') this.phase = 'build'
  }

  step(dt: number, allowed: boolean): void {
    if (!allowed) {
      if (this.phase === 'build' || this.phase === 'stay' || this.phase === 'pass') this.phase = 'off'
      if (this.phase === 'clear') return
    }
    switch (this.phase) {
      case 'clear':
        if ((this.left -= dt) > 0) return
        this.phase = 'build'
        this.events++
        break
      case 'build':
        this.k += dt / TIMES.build
        if (this.k >= 1) {
          this.phase = 'stay'
          this.left = this.between(TIMES.stay)
        }
        break
      case 'stay':
        if ((this.left -= dt) <= 0) this.phase = 'pass'
        break
      default:
        this.k -= dt / (this.phase === 'off' ? TIMES.off : TIMES.pass)
        if (this.k <= 0) {
          this.phase = 'clear'
          this.left = this.between(TIMES.clear)
          // the other mood follows more often than the same
          if (this.rnd() < 0.7) this.mood = this.mood ? 0 : 1
        }
    }
    this.k = Math.min(1, Math.max(0, this.k))
    this.level = this.k * this.k * (3 - 2 * this.k)
  }

  private between([from, to]: readonly [number, number]): number {
    return from + (to - from) * this.rnd()
  }
}

/** Gusts, 0..1: long lulls and a rise now and then, never the same twice running. */
export function gustAt(t: number): number {
  const g = 0.5 + 0.3 * Math.sin(t * 0.53) + 0.2 * Math.sin(t * 1.27 + 1.3)
  return g * g
}

// ---- how much

/** How much of the budget is drawn: the drawer's Particles and Reduce motion together. */
export function shareOf(particles: number, calm: boolean): number {
  return Math.min(1, Math.max(0, particles)) * (calm ? CALM.share : 1)
}

/** Takes from the weather when frames take too long, before anything else of the game has to give. */
export const KEEPER = { slow: 0.022, fast: 0.0175, after: 1.2, step: 0.7, least: 0.4 } as const

export class FrameKeeper {
  share = 1
  private over = 0

  /** A frame that was drawn, seconds. */
  frame(dt: number): void {
    // (one long frame is a hitch, not a slow phone)
    if (dt > KEEPER.slow) this.over += Math.min(dt, 0.05)
    else if (dt < KEEPER.fast) this.over = Math.max(0, this.over - dt * 2)
    if (this.over < KEEPER.after) return
    this.over = 0
    this.share = Math.max(KEEPER.least, this.share * KEEPER.step)
  }

  /** The air is clear: one step back up, to be tried in the next event. */
  rest(): void {
    this.over = 0
    this.share = Math.min(1, this.share / KEEPER.step)
  }
}

/** The part of a rank's fade in the shaders: with `fill` 0..1 the ranks below `fill * SPREAD` are seen. */
export const SPREAD = 1.15

/** How many of `most` have to be drawn for that. */
export function countFor(fill: number, most: number): number {
  return Math.min(most, Math.ceil(Math.max(0, fill) * SPREAD * most))
}
