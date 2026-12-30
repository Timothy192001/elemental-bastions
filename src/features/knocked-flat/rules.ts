// Which moment of the move a knocked-down body shows, and how much of it. Pure: no DOM, no three.js.
import { REACTION, TIME } from '../../combat/hit-reactions/config.ts'

/** Seconds of the whole move: exactly as long as the game keeps the fighter down. */
export const DOWN = TIME.down

export const KNOCK = {
  /** seconds from the stance into the fall, and out of the move into whatever the body does next */
  into: 0.09,
  out: 0.28,
  /** the same when the body is needed for something else at once */
  gone: 0.12,
  /** lying still: a second blow keeps the body here, and one who dies on the ground stays here */
  lie: 0.62,
  /** who has the spring for a kip-up leaves the ground for it here, in this long */
  kip: 0.6,
  whip: 0.18,
  /** from here on the body is on its way up */
  up: REACTION.rise.from,
} as const

/** A move the game shows on a body: which clip, the second of it, and a number of its own (hit-reactions counts downward). */
export interface Shown { readonly clip: string; readonly t: number; readonly serial: number }

/** Seconds since this body was floored (-1: it is not down). While it gets up without a kip-up, hit-reactions tells the
 *  body of a back-roll instead of the knockdown: the same clock, read back from that. */
export function downAt(downT: number, move: Shown | null): number {
  if (downT >= 0) return downT
  const R = REACTION.roll
  if (!move || move.clip !== R.clip || move.serial >= 0) return -1
  const { t } = move
  const u = t < R.feet ? (R.share * (t - R.from)) / (R.feet - R.from) : R.share + ((1 - R.share) * (t - R.feet)) / (R.to - R.feet)
  return KNOCK.up + (DOWN - KNOCK.up) * Math.min(1, Math.max(0, u))
}

const ease = (x: number): number => x * x * (3 - 2 * x)

/** One body's knockdown: `t` is the second of the move to show, `entering` how far the body has come into it from the pose
 *  it was struck in, `staying` how much of it is left against whatever the body does next. */
export class Knockdown {
  on = false
  /** a fall has just begun: the pose it falls out of is still to be taken */
  fresh = false
  t = 0
  entering = 0
  staying = 0
  private was = -1
  private age = 0
  /** seconds since the body began to leave the move (0: it has not), and how long that takes */
  private leaving = 0
  private over = 1

  /** How much of the move is on the body (0..1). */
  get weight(): number {
    return this.on ? this.staying : 0
  }

  clear(): void {
    this.on = this.fresh = false
    this.t = this.entering = this.staying = this.age = this.leaving = 0
    this.was = -1
  }

  /** `down`: `downAt`. `kip`: this knockdown ends in a kip-up. `busy`: the body has something else to do. */
  step(dt: number, alive: boolean, down: number, kip: boolean, busy: boolean): void {
    const was = this.was
    this.was = down
    if (alive && down >= 0) {
      // floored: from a stance, or once more on the way up (one who still lies there simply stays down)
      if ((was < 0 && down < KNOCK.lie) || (down < was - 1e-6 && (!this.on || this.leaving > 0 || this.t >= KNOCK.up))) {
        this.on = this.fresh = true
        this.t = this.age = this.leaving = 0
      }
    }
    if (!this.on) return
    this.age += dt
    if (this.leaving > 0) {
      this.leaving += dt
      this.t = Math.min(DOWN, this.t + dt)
    } else if (!alive) {
      // beaten where they lie: they do not stand up to fall once more
      if (this.t < KNOCK.up) this.t = Math.min(KNOCK.lie, this.t + dt)
      else this.leave(dt, KNOCK.gone)
    } else if (down >= 0) {
      this.t = Math.max(down, Math.min(this.t, KNOCK.lie))
      if (kip && down >= KNOCK.kip) this.leave(dt, KNOCK.whip)
    } else this.leave(dt, busy || this.t < DOWN - 0.1 ? KNOCK.gone : KNOCK.out)
    this.entering = ease(Math.min(1, this.age / KNOCK.into))
    const left = this.leaving > 0 ? Math.max(0, 1 - this.leaving / this.over) : 1
    this.staying = ease(left)
    if (left <= 0) this.on = false
  }

  private leave(dt: number, seconds: number): void {
    this.leaving = dt
    this.over = seconds
  }
}
