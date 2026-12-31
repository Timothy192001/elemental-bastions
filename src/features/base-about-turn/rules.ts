// Turning round at home (pure: no page, no three.js): a body goes the way it faces, slows into the turn and pushes off out of it.
// Nothing in here is made anew in a frame.

export const TURN = {
  /** The stick has to point this far off the way the body faces, or it is steering, which is the walker's own (rad). */
  from: { walk: 1.05, sprint: 1.9 },
  /** nearer than this to where the stick points and the walker has them back (rad) */
  done: 0.14,
  /** the boots are kept in order this long after (s) */
  after: 0.25,
  /** a stick nearer to its middle than this is let go of */
  stick: 0.05,
  /** the longest slice the turn is worked out in (s) */
  slice: 1 / 120,
  /** the quickest a body comes round (rad/s), how it gets there (rad/s each second) and how it settles (1/s) */
  rate: 9.5,
  gather: 150,
  settle: 11,
  /** what the boots hold sideways (m/s each second): the faster they are, the wider the turn */
  grip: 27,
  /** the turn is slowest while more than `wide` is left, and at full speed again from `near` (rad) */
  wide: 1.45,
  near: 0.35,
  /** a walk and a sprint: the speed in the middle of the turn (m/s), braking into it, pushing off out of it (m/s each second) */
  walk: { slow: 0.4, brake: 14, push: 8 },
  sprint: { slow: 1, brake: 34, push: 20 },
} as const

/** An angle that is off by at most one turn, back in -PI..PI. */
export const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a)

/** One walker's turn. */
export class Turn {
  on = false
  /** the way they face and go (rad), how fast that changes (rad/s) and how fast they go (m/s) */
  way = 0
  rate = 0
  speed = 0
  /** the side they turn to: 1 or -1 */
  private side = 1
  private since = 1

  /** a frame begins */
  tick(dt: number): void { this.since = this.on ? 0 : this.since + dt }
  /** on their way round, or only just come round */
  get round(): boolean { return this.on || this.since < TURN.after }

  /** The stick points to `wish` (rad), the body faces `yaw`. True: a turn is on, begun with this frame or before. */
  ask(yaw: number, wish: number, speed: number, rate: number, sprint: boolean): boolean {
    if (this.on) {
      // (a wall, or whoever else has a hand in it, has slowed them down)
      if (speed < this.speed) this.speed = speed
      const moved = wrap(this.way - yaw)
      // somebody put them somewhere else meanwhile
      if (moved > 0.3 || moved < -0.3) this.on = false
      else return true
    }
    const off = wrap(wish - yaw)
    const from = sprint && speed > TURN.sprint.slow ? TURN.from.sprint : TURN.from.walk
    if (!(off > from || off < -from)) return false
    this.on = true
    this.way = yaw
    this.speed = speed
    this.side = off < 0 ? -1 : 1
    // (somebody who comes round already goes on doing so)
    this.rate = Math.max(-TURN.rate, Math.min(TURN.rate, rate))
    return true
  }

  /** `dt` seconds on, the stick at `wish` asking for `top` m/s. */
  step(dt: number, wish: number, top: number, sprint: boolean): void {
    const pace = sprint ? TURN.sprint : TURN.walk
    const slow = pace.slow < top ? pace.slow : top
    const n = Math.ceil(dt / TURN.slice - 1e-6)
    const h = dt / n
    for (let i = 0; i < n; i++) {
      let left = wrap(wish - this.way)
      // straight behind them either side is as near: they keep to the one they began with
      if (left * this.side < 0 && (left > 2.6 || left < -2.6)) left += this.side * 2 * Math.PI
      else if (left !== 0) this.side = left < 0 ? -1 : 1
      const far = left < 0 ? -left : left
      const u = Math.max(0, Math.min(1, (TURN.wide - far) / (TURN.wide - TURN.near)))
      const want = slow + (top - slow) * u * u * (3 - 2 * u)
      const more = want - this.speed
      this.speed += Math.max(-pace.brake * h, Math.min(pace.push * h, more))
      const most = Math.min(TURN.rate, TURN.grip / Math.max(0.1, this.speed), TURN.settle * far)
      const turn = this.side * most - this.rate
      this.rate += Math.max(-TURN.gather * h, Math.min(TURN.gather * h, turn))
      this.way = wrap(this.way + this.rate * h)
    }
    const left = wrap(wish - this.way)
    if (left < TURN.done && left > -TURN.done) this.on = false
  }
}
