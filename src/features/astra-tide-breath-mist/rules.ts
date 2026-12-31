// Every number of the breath that shows in cold Tide air, and when a puff sets out (pure: no page, no Three.js).
//
// One pair of lungs: the motion library's own count of breaths (motion-graph.ts `breathT`, the curve of
// motion-follow.ts `breathAt`) says when the chest falls, and the puff leaves the lips just then. The city's weather
// (city-weather-events) says whether it snows. Everything below is in metres, seconds and shares of 0..1.

/** When in a breath (0..1 of one) the puff sets out, and how late in it one may still start. `breathAt` tops out at
 *  0.185 of a breath and its chest falls fastest at 0.35: the breath leaves the lips as the chest starts down. A frame
 *  that steps past `late` lets that breath go by: a long frame never makes a puff late, nor two. */
export const BREATH = { onset: 0.24, late: 0.1 } as const

/** Seconds of the resting hero: this slow (m/s) for this long before the breath shows. */
export const REST = { speed: 0.12, settle: 0.5 } as const

export const PUFF = {
  /** wisps a puff is made of: phones, middle and high quality */
  wisps: { low: 5, medium: 6, high: 7 },
  /** puffs that may be in the air at once (one a breath, each gone within a second: two would do) */
  pool: 3,
  /** seconds over which the wisps of one puff leave the lips; how long one lives at most, and at least */
  burst: 0.22,
  life: [0.58, 0.74] as const,
  /** how fast the breath leaves the lips (m/s), how much of it goes down, how far it fans out (share of its speed) */
  speed: 0.7,
  down: 0.32,
  fan: 0.16,
  /** seconds in which still air takes over a wisp's own speed; the cold air's lift (m/s2, warm breath rises a little) */
  drag: 0.24,
  lift: 0.05,
  /** the wisp's radius as it leaves and the most it spreads to (m), and how fast it gets there (s) */
  size: [0.02, 0.092] as const,
  grow: 0.3,
  /** how much a wisp hides what is behind it at most, before snowfall, depth and settings take their share */
  alpha: 0.5,
  /** seconds to come up out of nothing as it leaves the lips; the share of its life after which it begins to thin out */
  rise: 0.035,
  thin: 0.4,
  /** of the snow's own drift (city-weather-events LOOKS, gusts and all): what is felt down in a courtyard at head height */
  wind: 0.35,
  /** a little stir of its own (m/s), so no two drift alike */
  stir: 0.05,
} as const

/** With Reduce motion: slower, no stir of its own, a little fainter, and the wind felt less. */
export const CALM = { speed: 0.55, wind: 0.5, stir: 0, alpha: 0.8 } as const

/** How much a frame's step may be at most (s): a longer one is cut into steps of this. Beyond `most` steps, time is lost. */
export const STEP = { each: 1 / 30, most: 6 } as const

/** The longest a puff can be seen, from its first wisp to its last (s). */
export const SEEN = PUFF.burst + PUFF.life[1]

export type MistQuality = 'low' | 'medium' | 'high'

/** How many wisps a puff has: the quality's, times the drawer's Particles (never fewer than 3: it would read as a dot). */
export function wispsFor(quality: MistQuality, particles: number): number {
  const most = PUFF.wisps[quality]
  return Math.max(3, Math.min(most, Math.round(most * Math.min(1, Math.max(0, particles)))))
}

/** The weather's clock, as much of it as is read (city-weather-events rules.ts `WeatherClock`). */
export interface Sky {
  readonly phase: string
  readonly mood: number
  readonly level: number
}

/** Tide's first mood is snowfall (city-weather-events rules.ts LOOKS.tide.moods[0]); the other is sea mist. */
export const SNOWFALL_MOOD = 0

/** How much it snows (0..1), or -1 when there is no snowfall at all now: then what is in the air goes at once. */
export function snowfall(faction: string, sky: Sky | null): number {
  if (!sky || faction !== 'tide' || sky.mood !== SNOWFALL_MOOD) return -1
  if (sky.phase !== 'build' && sky.phase !== 'stay' && sky.phase !== 'pass') return -1
  return sky.level > 0 ? sky.level : -1
}

/** A puff is not worth setting out in so little snow: it would be all but unseen. */
export const FAINTEST = 0.08

/** How deep the breath is, from how quick it comes (1 rested; the library breathes quicker the harder the body worked). */
export function depthOf(rate: number): number {
  return Math.min(1.3, Math.max(0.85, 0.85 + 0.6 * (rate - 1)))
}

/**
 * Says once a breath, as the chest starts to fall, that a puff may set out. A frame that jumps over the moment (a long
 * frame, a tab that comes back, another body) lets that breath go: never two puffs for one breath, nor a late one.
 */
export class PuffClock {
  private last = Number.NaN

  /** `breaths`: the graph's own count. True at most once a breath, and only when `ready`. */
  step(breaths: number, ready: boolean): boolean {
    const shifted = breaths - BREATH.onset
    const n = Math.floor(shifted)
    const last = this.last
    this.last = n
    // (first sight; the same breath; or a jump over one or more, or back)
    if (last !== last || n !== last + 1) return false
    return ready && shifted - n < BREATH.late
  }

  /** Forget the breath: the next onset seen is taken as the first. */
  reset(): void {
    this.last = Number.NaN
  }
}

/** A share 0..1 eased at both ends. */
export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How much a wisp hides behind it, `age` seconds after it left the lips and with `life` seconds in all (before shares). */
export function wispAlpha(age: number, life: number): number {
  if (age <= 0 || age >= life) return 0
  const up = 1 - Math.exp(-age / PUFF.rise)
  const fade = 1 - smoothstep(PUFF.thin * life, life, age)
  return up * fade
}

/** A wisp's radius `age` seconds after it left the lips, times its own `size` (about 1). */
export function wispRadius(age: number, size: number): number {
  const [from, to] = PUFF.size
  return (from + (to - from) * (1 - Math.exp(-Math.max(0, age) / PUFF.grow))) * size
}
