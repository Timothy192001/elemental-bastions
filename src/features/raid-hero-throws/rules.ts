// The throws from the city's wall as a body makes them (pure): four figures as tables, and the clock that goes through one.
// What is thrown, when it leaves the hands and where it lands are the raid's own (wall-defense/elevatedAiming.ts).
import type { WallAbility } from '../../bases/city-expansion/wall-defense/index.ts'
import { clamp01, smooth } from '../../game/motion-math.ts'

/** one arm over the shoulder; both arms over the head; open palms pushed ahead and held there; both arms swept up from low */
export type FigureId = 'spear' | 'heave' | 'breath' | 'wave'

/** What a row holds. Metres for a leg of 0.86 m, x = the hero's left, y = up, z = ahead; degrees. */
export const AT = {
  /** hips down and ahead */
  down: 0, fwd: 1,
  /** back leaning forward, trunk turned to the left */
  lean: 2, twist: 3,
  /** the wrists */
  left: 4, right: 7,
  /** where the elbows point */
  elbowL: 10, elbowR: 13,
  /** hands bent back from the forearm, palms to the front */
  palm: 16,
} as const
export const ROW = 17
export type Row = readonly number[]

export interface Figure {
  /** held: the element gathers */
  readonly gather: Row
  /** furthest back, at `cock` of the wind-up */
  readonly back: Row
  readonly cock: number
  /** as it leaves the hands */
  readonly loose: Row
  /** where the arms run out */
  readonly after: Row
}

export const FIGURES: Readonly<Record<FigureId, Figure>> = {
  spear: {
    gather: [0.05, -0.03, -2, -24, 0.2, 1.4, 0.48, -0.36, 1.5, -0.08, 0.7, -0.7, 0, -0.8, -0.3, -0.5, 0],
    back: [0.06, -0.05, -4, -34, 0.16, 1.5, 0.48, -0.36, 1.62, -0.2, 0.7, -0.7, 0, -0.9, -0.1, -0.4, 0],
    cock: 0.5,
    loose: [0.05, 0.05, 4, 14, 0.36, 1.12, 0.16, -0.13, 1.88, 0.38, 0.6, -0.4, -0.7, -0.9, -0.3, 0.2, 0],
    after: [0.08, 0.08, 14, 26, 0.38, 1.04, 0.02, -0.02, 1.2, 0.54, 0.6, -0.3, -0.8, -0.8, -0.6, 0, 0],
  },
  heave: {
    gather: [0.13, -0.02, 16, 0, 0.17, 0.98, 0.46, -0.17, 0.98, 0.46, 0.8, -0.4, -0.3, -0.8, -0.4, -0.3, 0],
    back: [0.06, -0.05, -7, 0, 0.16, 1.86, 0, -0.16, 1.86, 0, 0.9, 0, 0.5, -0.9, 0, 0.5, 0.4],
    cock: 0.6,
    loose: [0.06, 0.04, 6, 0, 0.15, 1.86, 0.36, -0.15, 1.86, 0.36, 0.9, -0.3, 0.2, -0.9, -0.3, 0.2, 0.6],
    after: [0.12, 0.08, 20, 0, 0.2, 1.1, 0.58, -0.2, 1.1, 0.58, 0.8, -0.6, 0, -0.8, -0.6, 0, 0.3],
  },
  breath: {
    gather: [0.07, -0.02, 3, -8, 0.24, 1.24, 0.3, -0.25, 1.18, 0.26, 0.8, -0.5, -0.4, -0.8, -0.5, -0.4, 0.3],
    back: [0.07, -0.04, -3, -10, 0.27, 1.36, 0.2, -0.27, 1.34, 0.18, 0.9, -0.3, -0.4, -0.9, -0.3, -0.4, 0.5],
    cock: 0.45,
    loose: [0.08, 0.05, 6, 0, 0.12, 1.68, 0.47, -0.12, 1.66, 0.48, 0.8, -0.6, 0, -0.8, -0.6, 0, 1],
    after: [0.08, 0.04, 6, 0, 0.17, 1.46, 0.48, -0.17, 1.44, 0.48, 0.8, -0.6, 0, -0.8, -0.6, 0, 0.8],
  },
  wave: {
    gather: [0.1, -0.02, 12, -6, 0.4, 0.98, 0.06, -0.4, 0.98, 0.06, 0.6, 0.1, -0.8, -0.6, 0.1, -0.8, 0],
    back: [0.13, -0.03, 14, 0, 0.42, 0.96, -0.1, -0.42, 0.96, -0.1, 0.6, 0.2, -0.8, -0.6, 0.2, -0.8, 0],
    cock: 0.5,
    loose: [0.06, 0.05, 0, 0, 0.2, 1.82, 0.38, -0.2, 1.82, 0.38, 0.9, -0.3, 0, -0.9, -0.3, 0, 0.7],
    after: [0.06, 0.05, 4, 0, 0.27, 1.58, 0.46, -0.27, 1.58, 0.46, 0.9, -0.4, 0, -0.9, -0.4, 0, 0.9],
  },
}

/** The figure of a throw: by what it is, and a heavy lob takes both arms. */
export function figureOf(a: Pick<WallAbility, 'kind' | 'faction'>): FigureId {
  if (a.kind === 'stream') return 'breath'
  if (a.kind === 'wave') return 'wave'
  return a.kind === 'lob' && a.faction === 'stone' ? 'heave' : 'spear'
}

/** Seconds, and shares. */
export const THROW = {
  /** the arms come up for a held throw; for one that is off at once they have this share of its wind-up */
  rise: 0.16,
  hurry: 0.55,
  /** the arms run out after it has left; then they come down */
  out: 0.24,
  rest: 0.08,
  drop: 0.42,
  /** how fast a held throw settles into its gather (1/s) */
  settle: 11,
  /** the left boot steps out, this far (m), this high, and comes back */
  step: 0.24,
  far: 0.26,
  lift: 0.07,
  back: 0.34,
  /** over this speed (m/s) the legs belong to the walk, and how long the hand-over takes (s) */
  walking: 0.3,
  legs: 0.14,
  /** a full charge: the hips sink this much further (m), the arms shake by this much (m) */
  sink: 0.035,
  shake: 0.005,
} as const

const HOLD = 1, CAST = 2, OUT = 3, DROP = 4
/** `n`: numbers that change each tick, in one array so that none of them makes garbage */
const T = 0, WEIGHT = 1, WINDUP = 2, STAY = 3, STEP = 4, LEGS = 5, TIME = 6, RISE = 7

/** One hero's throw. `hold` or `cast` says what the hands are at, `step` once a frame after it; then `row` is the figure. */
export class ThrowClock {
  /** the figure now (`AT`) */
  readonly row = new Float64Array(ROW)
  private readonly from = new Float64Array(ROW)
  private readonly n = new Float64Array(8)
  private phase = 0
  private figure: Figure = FIGURES.spear

  /** 0..1: how much of the figure is on the arms and the trunk. */
  get weight(): number {
    return smooth(this.n[WEIGHT])
  }

  /** 0..1: how far the left boot has stepped out, and how high it is on its way (m). */
  get stride(): number {
    return smooth(this.n[STEP])
  }

  get lift(): number {
    return Math.sin(Math.PI * this.n[STEP]) * THROW.lift
  }

  /** 0..1: how much the hips and legs belong to the throw. */
  get legs(): number {
    return smooth(this.n[LEGS])
  }

  get active(): boolean {
    return this.phase > 0 || this.n[STEP] > 0
  }

  /** A throw is held and has not gone off. */
  get holding(): boolean {
    return this.phase === HOLD
  }

  clear(): void {
    this.phase = 0
    this.n.fill(0)
  }

  /** A throw is held. One that is under way runs out first. */
  hold(id: FigureId): void {
    if (this.phase === CAST || (this.phase === OUT && this.n[T] < this.n[STAY] + THROW.out)) return
    this.take(id, FIGURES[id].gather)
    this.n[RISE] = THROW.rise
    this.phase = HOLD
  }

  /** It goes off: `windup` seconds until it leaves the hands, `stay` seconds more of them leaving (a stream). */
  cast(id: FigureId, windup: number, stay = 0): void {
    this.take(id, FIGURES[id].gather)
    this.n[RISE] = Math.min(THROW.rise, windup * THROW.hurry)
    this.from.set(this.row)
    this.n[T] = 0
    this.n[WINDUP] = windup
    this.n[STAY] = stay
    this.phase = CAST
  }

  /** Let go of, or broken off: the arms come down. */
  drop(): void {
    if (this.phase === 0 || this.phase === DROP) return
    this.phase = DROP
  }

  private take(id: FigureId, first: Row): void {
    this.figure = FIGURES[id]
    // (whoever has the arms down begins at the figure, whoever is in one goes on from there)
    if (this.n[WEIGHT] <= 0) for (let i = 0; i < ROW; i++) this.row[i] = first[i]
  }

  /** `level`: the charge (0..1). `free`: nothing else needs the legs. */
  step(dt: number, level: number, free: boolean): void {
    if (!(dt > 0)) return
    const { n, row, from, figure } = this
    n[TIME] += dt
    n[LEGS] = clamp01(n[LEGS] + (free && this.phase > 0 || free && n[STEP] > 0 ? dt : -dt) / THROW.legs)
    if (this.phase === HOLD) {
      const k = 1 - Math.exp(-THROW.settle * dt)
      for (let i = 0; i < ROW; i++) row[i] += (figure.gather[i] - row[i]) * k
      row[AT.down] += THROW.sink * level * k
      const s = Math.sin(n[TIME] * 47) * THROW.shake * level
      row[AT.left + 1] += s
      row[AT.right + 1] -= s
    } else if (this.phase === CAST) {
      n[T] += dt
      const u = clamp01(n[T] / n[WINDUP])
      if (u < figure.cock) this.between(from, figure.back, smooth(u / figure.cock))
      else {
        // (slow at first and fastest as it leaves)
        const v = (u - figure.cock) / (1 - figure.cock)
        this.between(figure.back, figure.loose, v * v * (1.6 - 0.6 * v))
      }
      if (u >= 1) {
        this.phase = OUT
        n[T] -= n[WINDUP]
      }
    } else if (this.phase === OUT) {
      n[T] += dt
      const v = clamp01((n[T] - n[STAY]) / THROW.out)
      this.between(figure.loose, figure.after, 1 - (1 - v) * (1 - v))
      // a stream pushes back
      if (n[STAY] > 0) row[AT.fwd] -= (1 - v) * 0.012 * Math.sin(n[T] * 40)
      if (n[T] >= n[STAY] + THROW.out + THROW.rest) this.phase = DROP
    }
    if (this.phase === DROP) {
      n[WEIGHT] -= dt / THROW.drop
      if (n[WEIGHT] <= 0) {
        n[WEIGHT] = 0
        this.phase = 0
      }
    } else if (this.phase > 0) n[WEIGHT] = Math.min(1, n[WEIGHT] + dt / n[RISE])
    // the boot is out while the throw is on and comes back as the arms come down
    const out = free && this.phase > 0 && this.phase < DROP
    if (n[LEGS] <= 0) n[STEP] = 0
    else n[STEP] = clamp01(n[STEP] + (out ? dt / THROW.step : -dt / THROW.back))
  }

  private between(a: ArrayLike<number>, b: ArrayLike<number>, u: number): void {
    for (let i = 0; i < ROW; i++) this.row[i] = a[i] + (b[i] - a[i]) * u
  }
}
