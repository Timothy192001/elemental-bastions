// How hard a fighter has been working, and how wet that leaves the face (pure: no three, no page). One `Exertion` a body,
// stepped on the body's own clock (the animator's), so a paused match, a hit-stop or a body nobody animates dries no faster
// than it works. Allocation free once made: plain number fields, no arrays or closures on the step.

/** Every number of the sweat, in seconds, metres a second and shares 0..1. */
export const SWEAT = {
  /** seconds of all-out effort from a dry face to a fully wet one */
  build: 6,
  /** seconds of rest from fully wet to dry (and about one more while the breath settles: some twenty in all) */
  dry: 18,
  /** effort below this dries the face, above it wets it; at it, nothing changes */
  even: 0.2,
  /** ground speed (m/s) at which running starts to count, and where it counts in full (Base walks at 1.6, sprints at 5.15) */
  run: [2.3, 5.4] as const,
  /** how long a blow, a cast, a dodge or a hit keeps the body working (s): a fight is busy between its swings too */
  hold: 1.25,
  /** what holding a guard, flying and being hurt count for (shares of an all-out effort) */
  guard: 0.5,
  fly: 0.55,
  hurt: 0.75,
  /** a fight's blows and casts */
  strike: 1,
  /** seconds the effort takes to rise to a new level, and to fall from it (a stride's or a swing's jitter is smoothed) */
  rise: 0.35,
  fall: 0.6,
  /** the film: how much of the level it shows (a little ahead of the level, so the sheen starts soon after the effort) */
  film: 1.25,
  /** the beads: from this level they start to stand, at this one they are all out (they go before the film dries) */
  beads: [0.4, 0.96] as const,
  /** most bodies looked after at once; past it the furthest from mind (oldest step) is let go */
  most: 48,
} as const

/** What the body is doing this tick, as the game tells its animator (the fields of `CaptainState` read here). */
export interface Working {
  alive: boolean
  speed: number
  grounded: boolean
  comboStep: number
  cast: string
  charging: boolean
  blocking: boolean
  dodging: boolean
  stunned: boolean
  staggered: boolean
  hurt: boolean
  dashT: number
  pounding: boolean
  flying: string
  hits: number
  calm?: boolean
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const ramp = (x: number, a: number, b: number): number => clamp01((x - a) / (b - a))

/** One body's work and the water it leaves. */
export class Exertion {
  /** 0 dry .. 1 as wet as it gets */
  level = 0
  /** the effort now, smoothed (0..1) */
  effort = 0
  /** seconds a blow, cast or hit still keeps the body busy */
  private busy = 0
  /** the strength of what keeps it busy */
  private busyK = 0
  private hits = -1
  private alive = true

  /** Dry, as a body fresh from the pool or a new life is. */
  reset(): void {
    this.level = 0
    this.effort = 0
    this.busy = 0
    this.busyK = 0
    this.hits = -1
    this.alive = true
  }

  /** What the body is putting in now, before smoothing (0..1). */
  want(s: Working): number {
    if (!s.alive) return 0
    let k = s.grounded ? ramp(s.speed, SWEAT.run[0], SWEAT.run[1]) : 0
    if (s.flying !== '' && k < SWEAT.fly) k = SWEAT.fly
    if (s.blocking && k < SWEAT.guard) k = SWEAT.guard
    if (this.busy > 0 && k < this.busyK) k = this.busyK
    return k
  }

  /** One tick of the body's clock. */
  step(dt: number, s: Working): void {
    if (!(dt > 0)) return
    // a body that comes back to life is somebody fresh
    if (s.alive && !this.alive) this.reset()
    this.alive = s.alive
    const struck = this.hits >= 0 && s.hits !== this.hits
    this.hits = s.hits
    let k = 0
    if (s.comboStep >= 0 || s.cast !== '' || s.charging || s.pounding || s.dodging || s.dashT >= 0) k = SWEAT.strike
    else if (struck || s.stunned || s.staggered || s.hurt) k = SWEAT.hurt
    if (k > 0 && s.alive) {
      this.busy = SWEAT.hold
      if (k > this.busyK) this.busyK = k
    } else if (this.busy > 0) {
      this.busy -= dt
      if (this.busy <= 0) {
        this.busy = 0
        this.busyK = 0
      }
    }
    const want = this.want(s)
    const tau = want > this.effort ? SWEAT.rise : SWEAT.fall
    this.effort = want + (this.effort - want) * Math.exp(-dt / tau)
    this.level = clamp01(this.level + dt * rate(this.effort))
  }

  /** How much of the broad sheen shows (0..1). */
  get film(): number {
    return clamp01(this.level * SWEAT.film)
  }

  /** How many of the beads stand, and how big (0..1). */
  get beads(): number {
    return beadsOf(this.level)
  }
}

/** Level gained (or, below `even`, lost) per second at an effort: an all-out effort wets in `build` seconds, rest dries in
 *  `dry`; between the two it is a straight line each side of `even`. */
export function rate(effort: number): number {
  const e = SWEAT.even
  return effort >= e ? (effort - e) / (1 - e) / SWEAT.build : -(e - effort) / e / SWEAT.dry
}

export function beadsOf(level: number): number {
  return ramp(level, SWEAT.beads[0], SWEAT.beads[1])
}
