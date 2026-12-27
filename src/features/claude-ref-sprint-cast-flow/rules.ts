// Out of a run into a move and on again: every number, and the rules without a game round them. Pure: no DOM, no three.js,
// and nothing is made in a tick (flat numbers in objects that are there from the start).

export const FLOW = {
  /** seconds a hand may be early or late: two buttons this close together are a chain, and a sprint let go of this
   *  shortly before still counts */
  buffer: 0.15,
  /** a press in a chain waits for the move before it at most this long (s): behind a long one it would come as a surprise */
  wait: 0.8,
  /** slower than this it is no run (m/s), and faster than this only what the legs run of themselves is carried on (an open
   *  road's sprint, not a dodge's first push) */
  run: 3,
  most: 7.6,
  /** a run remembered from within `buffer` lifts what there is now by at most so much (m/s) */
  lift: 1.2,
  /** the stick counts as pushed from here */
  stick: 0.3,
  /** a move that plants the feet: the run goes out over so many seconds, but is over by this share of the time to the
   *  first mark the feet have to stand for */
  heavy: { time: 0.36, least: 0.14, plant: 0.9 },
  /** a held charge takes its stance at once: a shorter way to it (s) */
  charge: 0.24,
  /** a move the legs walk under: how slowly the run settles into that walk (s), and how much quicker the walk is with a
   *  sprint held (a match's sprint against its run) */
  light: { settle: 0.3, sprint: 1.32 },
  /** a punch: how slowly the run settles into the punch's own pace (s) */
  strike: 0.26,
  /** the stick let go of, and pushed the other way: the run goes out so many times as fast */
  loose: 1.6,
  against: 3,
  /** the run goes backwards from where the move faces: this share of the time */
  behind: 0.55,
  /** a dodge with a sprint held runs out of its last part, from this share of it on, up to so many m/s */
  dodge: { from: 0.6, speed: 5.2 },
  /** nobody is run into: this far from edge to edge it stops (m) */
  gap: 0.35,
  /** the legs run on under the move from the second speed up, and stand below the first (m/s) */
  legs: [0.8, 2.4],
  /** the Base: a sprint counts once it has been held for so long (s); within `buffer` of the last it goes straight on */
  deliberate: 0.12,
} as const

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)
/** 0 to 1 and level at both ends. */
export const ease = (u: number): number => {
  const v = clamp01(u)
  return v * v * (3 - 2 * v)
}
export const legsAt = (speed: number): number => clamp01((speed - FLOW.legs[0]) / (FLOW.legs[1] - FLOW.legs[0]))

/** The way the body last went, remembered a moment: a hand that lets go of the sprint a little before the button is no stop. */
export class Memory {
  x = 0
  z = 0
  private best = 0
  private age = 9

  reset(): void {
    this.x = this.z = this.best = 0
    this.age = 9
  }

  /** A tick: the body goes (vx, vz) m/s now, `legs` m/s of it run by its own legs. */
  step(dt: number, vx: number, vz: number, legs = 0): void {
    const v = Math.sqrt(vx * vx + vz * vz)
    this.age += dt
    if (v >= this.best || this.age > FLOW.buffer) {
      this.best = v
      this.age = 0
    }
    // (as it goes now, a little of what it was put back: never so much that it jumps ahead)
    let to = this.best < v + FLOW.lift ? this.best : v + FLOW.lift
    const most = legs > FLOW.most ? legs : FLOW.most
    if (to > most) to = most
    const k = v > FLOW.run / 2 ? to / v : 0
    this.x = k ? vx * k : 0
    this.z = k ? vz * k : 0
  }
}

/** Whether something was on within the last `buffer` seconds. */
export class Late {
  private left = 0
  reset(): void {
    this.left = 0
  }
  step(dt: number, on: boolean): boolean {
    this.left = on ? FLOW.buffer : this.left > dt ? this.left - dt : 0
    return on || this.left > 0
  }
}

/** none; a move that plants the feet (or a charge); one the legs walk under; a punch; a dodge */
export type GlideKind = '' | 'heavy' | 'light' | 'strike' | 'dodge'

/** The run that goes on under a move: `x, z` is how fast the body still goes of itself (m/s, world). */
export class Glide {
  kind: GlideKind = ''
  x = 0
  z = 0
  private x0 = 0
  private z0 = 0
  private t = 0
  private time = 1
  /** how fast it was as it began */
  private top = 0

  get speed(): number {
    return Math.sqrt(this.x * this.x + this.z * this.z)
  }

  stop(): void {
    this.kind = ''
    this.x = this.z = 0
  }

  /**
   * A move takes the body while it goes (vx, vz). `time`: seconds until the feet must stand ('heavy'); `yaw`: the way the
   * move faces. Returns whether there is a run to carry on.
   */
  begin(kind: GlideKind, vx: number, vz: number, time: number, yaw: number): boolean {
    this.stop()
    const v = Math.sqrt(vx * vx + vz * vz)
    if (kind !== 'dodge' && v < FLOW.run) return false
    this.kind = kind
    this.t = 0
    if (kind === 'dodge') return true
    this.x = this.x0 = vx
    this.z = this.z0 = vz
    this.top = v
    // straight on or to the side 1, right back `behind`
    const along = (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / v
    this.time = time * (along < 0 ? 1 + along * (1 - FLOW.behind) : 1)
    return true
  }

  /**
   * A tick. (sx, sz): the stick, world, at most 1 long; (wx, wz): the walk the move itself allows now; `sprint`: held, or
   * only just let go of; `through`: how much of a dodge is over (0..1).
   */
  step(dt: number, sx: number, sz: number, wx: number, wz: number, sprint: boolean, through: number): void {
    const { kind } = this
    if (!kind) return
    const push = Math.sqrt(sx * sx + sz * sz)
    if (kind === 'dodge') {
      const v = sprint && push > FLOW.stick ? FLOW.dodge.speed * ease((through - FLOW.dodge.from) / (1 - FLOW.dodge.from)) : 0
      this.x = v ? (sx / push) * v : 0
      this.z = v ? (sz / push) * v : 0
      return
    }
    // with the stick, without it, against it
    let rate: number = FLOW.loose
    if (push > FLOW.stick) {
      const v = this.speed
      const along = v > 0.01 ? (this.x * sx + this.z * sz) / (v * push) : 1
      rate = along >= 0.3 ? 1 : along < -0.3 ? FLOW.against : 1 + ((0.3 - along) / 0.6) * (FLOW.against - 1)
    }
    if (kind === 'heavy') {
      this.t += dt * rate
      const k = 1 - ease(this.t / this.time)
      this.x = this.x0 * k
      this.z = this.z0 * k
      if (k <= 0) this.stop()
      return
    }
    const light = kind === 'light'
    const k = 1 - Math.exp((-dt * rate) / (light ? FLOW.light.settle : FLOW.strike))
    let more = light ? (sprint ? FLOW.light.sprint : 1) : 0
    if (more > 1) {
      // (no quicker than it came, or than the walk is of itself)
      const w = Math.sqrt(wx * wx + wz * wz)
      if (w * more > this.top) more = w < this.top ? this.top / w : 1
    }
    this.x += (wx * more - this.x) * k
    this.z += (wz * more - this.z) * k
    if (!light && this.speed < 0.3) this.stop()
  }

  /** Somebody stands `dx, dz` away, `room` m being as near as one gets: the part that goes at them is taken out. */
  mind(dx: number, dz: number, room: number): void {
    const d2 = dx * dx + dz * dz
    if (d2 > room * room || d2 < 1e-6) return
    const d = Math.sqrt(d2)
    const at = (this.x * dx + this.z * dz) / d
    if (at <= 0) return
    this.x -= (dx / d) * at
    this.z -= (dz / d) * at
    const was = (this.x0 * dx + this.z0 * dz) / d
    this.x0 -= (dx / d) * was
    this.z0 -= (dz / d) * was
  }

  /** How much is missing (m/s, along the glide) when the body already goes (vx, vz): never more than the run there was. */
  missing(vx: number, vz: number): number {
    const v = this.speed
    if (v < 0.05) return 0
    const m = v - (vx * this.x + vz * this.z) / v
    return m > 0 ? m : 0
  }
}

/** The first mark of a move for which the feet have to stand, in seconds from its start. `marks`: [name, frame] in order. */
export function plantTime(marks: readonly (readonly [string, number])[], rate: number, fps = 30): number {
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]
    if (m[0] !== 'gather' && m[0] !== 'raise' && m[0] !== 'gauntlets' && m[0] !== 'swirl') return (m[1] - 1) / (fps * rate)
  }
  return Infinity
}

/** Seconds over which the run goes out under a move that plants the feet. */
export function heavyTime(plant: number): number {
  const { time, least, plant: share } = FLOW.heavy
  const t = plant * share
  return t < least ? least : t < time ? t : time
}

// ---- the buttons ---------------------------------------------------------------------------------------------------------

/** The one press the game itself remembers, and the move under way: its own object, read and written in place. */
export interface Hands {
  id: string | null
  frame: number
  plan: { readonly cancel: number; readonly rate: number } | null
  want: string | null
  wantT: number
  wantX: number
  wantZ: number
  wantCharge: number
}
const DODGE = 'dodge'
/** Tears free of ice and stuns: nothing is lined up round it. */
const FREE = 'break-free'

/**
 * Two buttons pressed one right after the other. The game keeps one press, for a third of a second: a second one wipes out
 * the first, and one made early in a dodge is forgotten before the dodge is over. Here both come, in the order they were
 * pressed, but a dodge always first. Only while a move has the body: with free hands the last button counts, as ever.
 * `before` and `after` the game's own tick.
 */
export class Chain {
  /** what comes after the press that is waiting now */
  next: string | null = null
  private nx = 0
  private nz = 0
  private charge = 0
  private age = 0
  /** the press that is waiting does not grow old */
  private kept = false
  /** the waiting press as it was left, and seconds since it was made */
  private last: string | null = null
  private asked = 9
  /** seconds the move under way has been going */
  private since = 9
  // the press that was waiting before the tick
  private was: string | null = null
  private wt = 0
  private wx = 0
  private wz = 0
  private wc = 0

  reset(): void {
    this.next = this.last = this.was = null
    this.kept = false
    this.since = this.asked = 9
    this.age = 0
  }

  before(h: Hands): void {
    if (h.want !== this.last) this.asked = 0
    this.was = h.want
    this.wt = h.wantT
    this.wx = h.wantX
    this.wz = h.wantZ
    this.wc = h.wantCharge
  }

  private queue(id: string, x: number, z: number, charge: number): void {
    this.next = id
    this.nx = x
    this.nz = z
    this.charge = charge
    this.age = 0
  }

  /** `started`: the move that began in this tick; `free`: the hands are the player's own (no stun, no guard, the round on). */
  after(h: Hands, dt: number, started: string | null, free: boolean): void {
    if (!free) {
      this.reset()
      this.last = h.want
      return
    }
    this.since = started ? 0 : this.since + dt
    this.asked += dt
    // how long the move under way still has the body (s)
    const left = h.id && h.plan ? (h.plan.cancel - h.frame) / (30 * h.plan.rate) : 0
    const { was } = this
    if (was && was !== FREE && this.asked <= FLOW.buffer + dt) {
      if (started === DODGE) {
        if (was !== DODGE) this.queue(was, this.wx, this.wz, this.wc)
      } else if (!started && h.want && h.want !== was && h.want !== FREE && left > 0 && left <= FLOW.wait) {
        // the second has wiped out the first
        if (h.want === DODGE) this.queue(was, this.wx, this.wz, this.wc)
        else {
          this.queue(h.want, h.wantX, h.wantZ, h.wantCharge)
          h.want = was
          h.wantT = this.wt
          h.wantX = this.wx
          h.wantZ = this.wz
          h.wantCharge = this.wc
        }
      }
    }
    if (h.want !== this.last) {
      this.kept = false
      if (h.want !== was) this.asked = 0
    }
    if (this.next) {
      this.age += dt
      if (this.age > FLOW.wait) this.next = null
      else if (!h.want) {
        // its turn: the one before has begun, or could not
        h.want = this.next
        h.wantT = 0
        h.wantX = this.nx
        h.wantZ = this.nz
        h.wantCharge = this.charge
        this.next = null
        this.kept = true
        this.asked = 0
      }
    }
    if (!h.want) this.kept = false
    else if (left > 0 && h.want !== h.id) {
      if (!this.kept && left <= FLOW.wait && this.asked <= dt && (h.id === DODGE || this.since <= FLOW.buffer)) this.kept = true
      if (this.kept) h.wantT = 0
    }
    this.last = h.want
  }
}

// ---- the Base ------------------------------------------------------------------------------------------------------------

/** A walk at home stays one until a sprint is meant: a thumb that brushes the rim of its stick is not. */
export class Deliberate {
  private held = 0
  private off = 9

  reset(): void {
    this.held = 0
    this.off = 9
  }

  /** Whether the sprint counts now. */
  step(dt: number, asked: boolean): boolean {
    if (!asked) {
      this.off += dt
      if (this.off > FLOW.buffer) this.held = 0
      return false
    }
    this.off = 0
    this.held += dt
    // (the first frame counts from its end, whatever the frame rate)
    return this.held > FLOW.deliberate + 1e-6
  }
}
