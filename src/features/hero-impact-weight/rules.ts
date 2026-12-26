// How a body's weight meets the ground (pure): when a boot comes down, how hard a landing is, and the small give of the
// knees after a landing or a big release. Every number of the feature is here.
import { WALKER } from '../../bases/walker/walker.ts'
import { landStrength, type KickKind } from '../../game/foot-kick.ts'
import { FOOT, paceFor, type Pace, type Surface } from '../../game/footsteps.ts'
import { HOLD } from '../../game/hold-charge.ts'

/** What the walkable city has underfoot. */
export type CitySurface = Extract<Surface, 'dirt' | 'stone' | 'wood'>

export const WEIGHT = {
  boot: {
    /** the sole is off the ground from this height over its standing on, and has come down under that one (m) */
    up: 0.032,
    down: 0.014,
    /** a standing sole is at most this high (m), and what was measured is forgotten this quickly (m/s) */
    sole: 0.03,
    forget: 0.006,
    /** seconds between two steps of one boot, at least */
    rest: 0.16,
    /** slower than this over the ground (m/s) the feet only shuffle: nothing is heard or seen */
    moving: 0.35,
  },
  /** nothing more is said of the boots for so long after a landing (s) */
  landed: 0.18,
  /** how loud a step is beside the pack's own level; earth is softer than paving */
  step: { dirt: 0.8, stone: 0.85, wood: 0.9 } satisfies Record<CitySurface, number>,
  /** the body's give: how deep (m), how quick (rad/s), how soon it is still (1 = no coming back up) */
  settle: {
    land: [0.012, 0.034],
    release: [0.01, 0.026],
    most: 0.04,
    speed: 15,
    damp: 0.55,
    /** the coming back up is held to this share: the knees are nearly straight there */
    rise: 0.3,
    /** the chest goes with it by this much at the deepest (radians), and the head stays level */
    nod: 0.045,
    /** it goes as the hero sets off (m/s): a walk or a run has the legs to itself */
    stride: [0.4, 1.4],
    /** Reduce Motion */
    calm: 0.5,
  },
  release: {
    /** a smaller charge is a light move */
    from: HOLD.shock,
    /** the slam of the charged stance has the body until then (s after the blow, src/features/hold-charge/stance.ts) */
    after: 0.42,
  },
} as const

export interface Step {
  pace: Pace
  /** 0..1, for the dust; the sound has `loud` */
  hard: number
  loud: number
}

/** One boot's heights over the ground (m, 0 = the sole lies on it): `heel` and `toe`. True in the tick it comes down. */
export class Boot {
  private up = false
  /** how high this one stands when it stands: soles and gaits differ by a finger's breadth */
  private stands: number = WEIGHT.boot.sole
  private since = Infinity

  step(dt: number, heel: number, toe: number): boolean {
    const B = WEIGHT.boot
    this.since += dt
    const low = Math.min(heel, toe)
    this.stands = Math.max(0, Math.min(low, this.stands + B.forget * dt, B.sole))
    if (low > this.stands + B.up) this.up = true
    else if (this.up && low < this.stands + B.down) {
      this.up = false
      if (this.since < B.rest) return false
      this.since = 0
      return true
    }
    return false
  }

  /** It stands, whatever it did before. */
  reset(): void {
    this.up = false
    this.since = Infinity
  }
}

/** A step at `speed` m/s over the ground of the city; null when the feet only shuffle. */
export function stepAt(speed: number, surface: CitySurface, out: Step = { pace: 'walk', hard: 0, loud: 0 }): Step | null {
  if (!(speed > WEIGHT.boot.moving)) return null
  out.pace = paceFor(speed, WALKER.speed)
  out.hard = Math.min(1, speed / (WALKER.speed * WALKER.sprint))
  out.loud = FOOT.step[out.pace] * WEIGHT.step[surface]
  return out
}

/** The puff a step raises (src/game/foot-kick.ts): at a walk only loose earth gives any. */
export function puffOf(pace: Pace, surface: CitySurface): KickKind | null {
  if (surface === 'wood') return null
  if (pace === 'walk') return surface === 'dirt' ? 'run' : null
  if (pace === 'run') return surface === 'dirt' ? 'sprint' : 'run'
  return surface === 'dirt' ? 'start' : 'sprint'
}

/** Notices a landing from the height of the feet (m, in the world) and whether they stand. */
export class Fall {
  private high = -Infinity
  private air = false

  /** 0, or how hard they come down in this tick (0..1). */
  step(y: number, grounded: boolean): number {
    if (!grounded) {
      this.high = this.air ? Math.max(this.high, y) : y
      this.air = true
      return 0
    }
    const hard = this.air ? landStrength(this.high - y) : 0
    this.air = false
    return hard
  }

  reset(): void {
    this.air = false
  }
}

const mix = (a: readonly [number, number], k: number): number => a[0] + (a[1] - a[0]) * k

/** How deep the knees give (m). `hard` as `Fall` has it. */
export const landDepth = (hard: number): number => (hard > 0 ? mix(WEIGHT.settle.land, Math.min(1, hard)) : 0)

/** ... and after a charged move of `level` 0..1; a light one gives nothing. */
export const releaseDepth = (level: number): number => {
  const { from } = WEIGHT.release
  return level < from ? 0 : mix(WEIGHT.settle.release, Math.min(1, (level - from) / (1 - from)))
}

/** A push down on a damped spring. It never adds up to more than `most`, whatever comes at once. */
export class Settle {
  private x = 0
  private v = 0
  private due = 0
  private wait = 0

  /** metres the hips are lower now (a little under 0 as they come back up) */
  get now(): number {
    return this.x < 0 ? this.x * WEIGHT.settle.rise : this.x
  }

  get still(): boolean {
    return this.x === 0 && this.v === 0
  }

  /** Something heavy, `depth` metres deep; `after` seconds from now. Of two that wait the deeper one counts. */
  push(depth: number, after = 0): void {
    if (!(depth > 0)) return
    if (after > 0) {
      this.due = Math.max(this.due, depth)
      this.wait = after
      return
    }
    const { speed, damp, most } = WEIGHT.settle
    // the speed from which such a spring goes exactly that deep
    const w = Math.sqrt(1 - damp * damp)
    const kick = Math.min(most, depth) * speed * Math.exp((damp / w) * Math.atan2(w, damp))
    this.v = Math.max(this.v, kick)
  }

  step(dt: number): number {
    if (this.due > 0 && (this.wait -= dt) <= 0) {
      const depth = this.due
      this.due = 0
      this.push(depth)
    }
    if (this.still) return 0
    const { speed, damp, most } = WEIGHT.settle
    const n = Math.max(1, Math.ceil(dt * 240 - 1e-6))
    const h = dt / n
    for (let i = 0; i < n; i++) {
      this.v += (-speed * speed * this.x - 2 * damp * speed * this.v) * h
      this.x = Math.min(most, this.x + this.v * h)
    }
    if (Math.abs(this.x) < 2e-5 && Math.abs(this.v) < 1e-3) this.x = this.v = 0
    return this.now
  }

  reset(): void {
    this.x = this.v = this.due = this.wait = 0
  }
}
