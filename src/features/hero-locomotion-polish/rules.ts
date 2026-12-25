// How much the polish adds, and when (pure). The motion library already leans, banks, plants and swings (motion-graph.ts,
// motion-gait.ts, motion-legs.ts); everything here is what is laid on top of it, and nothing of it is left on a body that
// stands still or runs straight on at one speed, but for the hips' share of the stride.
import { clamp, ramp, type Spring } from '../../game/motion-math.ts'

export const POLISH = {
  /** what the graph does (`MotionGraph.state`) while the legs carry the body by themselves; a blow, a cast, a dodge, a jump
   *  or a guard is its clip and nothing else. How quickly the polish comes and goes (s) */
  states: /^(idle|loco|start|stop|pivot|land)$/,
  fade: 0.12,
  /** speed is felt (s), and followed (s) */
  felt: 0.1,
  ease: 0.11,
  /** radians a m/s2: into a push, back against the brake, into a turn; the most of each */
  push: 0.0042,
  brake: 0.0034,
  side: 0.0042,
  most: { push: 0.055, brake: 0.034, side: 0.055 },
  /** the trunk's own angle from which less is added, and past which nothing is (radians): upright stays upright */
  room: [0.1, 0.19],
  /** how far the hips go along with a lean (leg lengths a radian), and how much of it neck and head take back */
  hips: 0.33,
  level: 0.6,
  /** the hips go with the leg that is ahead (radians at a full stride), the waist gives it back to the chest */
  stride: { turn: 0.05, full: 0.45 },
  /** a heel comes down first: how far its toes are up (radians) at a walk, a jog and a sprint (at these m/s); how far ahead
   *  of the hips a foot does it, and how near the ground (leg lengths) */
  heel: { up: [0.3, 0.24, 0.15], at: [1.6, 3.9, 5.2], ahead: [0.06, 0.24], low: [0.035, 0.13] },
  /** coming to a stand from a run: the knees take it (m) and the chest nods (radians), once; the spring (rad/s, damping) */
  settle: { from: [1, 4.5], still: 0.35, down: 0.024, nod: 0.022, speed: 15, damp: 0.62 },
} as const

/** `x` while small, never past `most`, no corner on the way. */
export const soft = (x: number, most: number): number => most * Math.tanh(x / most)

/** Lean along the run (radians, + = the way it goes) for a change of speed of `a` m/s2. */
export function pushLean(a: number): number {
  return a > 0 ? soft(a * POLISH.push, POLISH.most.push) : soft(a * POLISH.brake, POLISH.most.brake)
}

/** Lean across the run (radians, + = to its left) for `a` m/s2 to the left. */
export function turnBank(a: number): number {
  return soft(a * POLISH.side, POLISH.most.side)
}

/** What of an added lean of `add` a trunk that leans by `now` already still takes: all of it on the way back upright. */
export function roomFor(add: number, now: number): number {
  return add * now <= 0 ? add : add * (1 - ramp(Math.abs(now), POLISH.room[0], POLISH.room[1]))
}

/** The hips' extra turn (radians, + = to the left) with the right knee `lead` leg lengths ahead of the left one. */
export function hipTurn(lead: number): number {
  return POLISH.stride.turn * Math.tanh(lead / POLISH.stride.full)
}

/** How far the toes are up as a heel comes down at `v` m/s (radians against flat). */
export function heelUp(v: number): number {
  const { up, at } = POLISH.heel
  return v < at[1] ? up[0] + (up[1] - up[0]) * ramp(v, at[0], at[1]) : up[1] + (up[2] - up[1]) * ramp(v, at[1], at[2])
}

/** What a foot's toes still have to come up (radians): `pitch` = how far they are up now, `ahead` of the hips along the
 *  run and `high` over the ground in leg lengths. It is gone by the time the foot is under the body: heel, sole, ball. */
export function heelRoll(v: number, pitch: number, ahead: number, high: number): number {
  const H = POLISH.heel
  const k = ramp(ahead, H.ahead[0], H.ahead[1]) * (1 - ramp(high, H.low[0], H.low[1]))
  return k > 0 ? clamp(heelUp(v) - pitch, 0, H.up[0]) * k : 0
}

/** The knees and the chest as a run comes to a stand. */
export class Settle {
  /** 0..1 (a little under 0 as it comes back) */
  get now(): number {
    return this.s.x
  }
  private readonly s: Spring = { x: 0, v: 0 }
  private top = 0

  step(dt: number, speed: number): number {
    const S = POLISH.settle
    // (the best of the last moments: a walker who slows down first has less to take up)
    this.top = Math.max(speed, this.top - this.top * Math.min(1, dt * 2.5))
    if (speed < S.still && this.top > S.from[0]) {
      const w = Math.sqrt(1 - S.damp * S.damp)
      const peak = S.speed * Math.exp((S.damp / w) * Math.atan2(w, S.damp))
      this.s.v = Math.max(this.s.v, ramp(this.top, S.from[0], S.from[1]) * peak)
      this.top = 0
    }
    if (this.s.x === 0 && this.s.v === 0) return 0
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6))
    const h = dt / n
    for (let i = 0; i < n; i++) {
      this.s.v += (-S.speed * S.speed * this.s.x - 2 * S.damp * S.speed * this.s.v) * h
      this.s.x += this.s.v * h
    }
    if (Math.abs(this.s.x) < 1e-3 && Math.abs(this.s.v) < 1e-2) this.reset(this.top)
    return this.s.x
  }

  reset(top = 0): void {
    this.s.x = this.s.v = 0
    this.top = top
  }
}
