// What the action camera adds to the game's own: how much wider the view opens at a sprint, how far it swings out and banks
// in a strafe, and how it settles on a cast. Pure: no three.js, no page, and nothing is made anew in a frame.
//
// It never clips because it never goes far enough to: the game keeps its camera `REACH.pad` clear of everything solid, and
// the eye is moved by no more than what the lens leaves of that (`eyeRoom`). The rest is turning and field of view.
import { REACH } from '../../game/camera.ts'

export const ACTION = {
  run: {
    /** none of it at a walk (5.2 m/s), about half at a fight's sprint (6.9), all of it on the open road (m/s) */
    speed: [5.4, 8.2],
    /** degrees wider, on top of the 3 the game adds itself; an upright phone's view is tall already: this share of them */
    fov: 5,
    upright: 0.6,
    /** high up the game has a flight's view of its own: none of ours is left (m over the ground) */
    high: [2.5, 5],
  },
  strafe: {
    /** sideways as the picture sees it (m/s) */
    speed: [0.8, 6.5],
    /** the eye swings out the way they run (m), the view turns the same way to show what they run into (radians) */
    out: 0.13,
    turn: 0.03,
    /** ... and leans into it (radians) */
    bank: 0.023,
  },
  cast: {
    /** degrees narrower, and in toward the hero (m) */
    fov: 4,
    push: 0.12,
    /** how much of it a move has that is simply thrown, and for how long (s): casts in a row are one focus, not a pump */
    thrown: 0.7,
    hold: 0.4,
    /** a charge starts with this much of it and grows to all */
    charge: 0.5,
    /** what a full focus takes away: of the sprint's width, of the strafe's swing and bank */
    calmRun: 0.8,
    calmStrafe: 0.6,
  },
  /** backed up against a wall the hero fills the picture: nothing of all this from here down, all from there up (m) */
  room: [1.6, 3.2],
  /** never wider than this, whatever the player's own setting (degrees) */
  widest: 88,
  /** the game's camera has left its place by so much (m): it is filming something, and is left alone */
  filmed: [0.7, 1.6],
  /** seconds over which a speed is read (a frame's own is all jitter) */
  read: 0.07,
  /** the game's longest tick (s) */
  tick: 0.05,
  /** further than this in one frame (m) is a new place, not a run */
  cut: 3,
} as const

/** The three things that move, each on a spring of its own; seconds to come and to go. */
const RUN = 0
const SIDE = 1
const FOCUS = 2
const COME = [0.36, 0.3, 0.2]
const GO = [0.55, 0.34, 0.5]

/** 0 at `a`, 1 at `b`, soft at both ends. */
export function ramp(a: number, b: number, v: number): number {
  const u = (v - a) / (b - a)
  return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)
}

/** How far the eye may be moved (m) with no corner of the picture nearer to a wall than the wall: the game's margin less
 *  the distance from the eye to a corner of its near plane. */
export function eyeRoom(near: number, fov: number, aspect: number): number {
  const t = Math.tan((fov * Math.PI) / 360)
  return Math.max(0, REACH.pad - near * Math.sqrt(1 + t * t * (1 + aspect * aspect)))
}

/** One frame as the game has made it. */
export interface Frame {
  dt: number
  /** a match is being played and the hero stands; false: softly back to the game's own picture */
  live: boolean
  /** the hero over the ground, and their height over it (m) */
  x: number
  z: number
  y: number
  /** the way the camera looks (0 = +Z), and how far it is from the hero over the ground (m) */
  yaw: number
  dist: number
  /** the view as the game has it (degrees), the picture's shape, its near plane (m) and `portraitShare` */
  fov: number
  aspect: number
  near: number
  upright: number
  /** the held move's charge, 0..1; -1: none is held */
  charge: number
  /** how far the game's camera is from its own place (m) */
  off: number
}

export const newFrame = (): Frame => ({ dt: 0, live: false, x: 0, z: 0, y: 0, yaw: 0, dist: 6, fov: 58, aspect: 1.6, near: 0.12, upright: 0, charge: -1, off: 0 })

export class ActionFrame {
  /** what to add this frame: degrees of view, metres for the eye, a turn about the vertical and a roll (radians) */
  fov = 0
  eyeX = 0
  eyeZ = 0
  turn = 0
  roll = 0
  private readonly at = new Float64Array(3)
  private readonly speed = new Float64Array(3)
  private readonly to = new Float64Array(3)
  /** where the hero was, how fast they go (m/s), and what is left of the last thrown move (s) */
  private readonly was = new Float64Array([NaN, NaN, 0, 0, 0])

  /** The hero throws a move now. */
  cast(): void {
    this.was[4] = ACTION.cast.hold
  }

  reset(): void {
    this.at.fill(0)
    this.speed.fill(0)
    this.to.fill(0)
    this.was.fill(0)
    this.was[0] = this.was[1] = NaN
    this.fov = this.eyeX = this.eyeZ = this.turn = this.roll = 0
  }

  step(f: Frame): void {
    if (f.dt > 0) {
      this.read(f)
      this.wish(f)
      this.spring(f.dt)
    }
    this.shift(f)
  }

  private read(f: Frame): void {
    const { was } = this
    const dx = f.x - was[0]
    const dz = f.z - was[1]
    was[0] = f.x
    was[1] = f.z
    was[4] = Math.max(0, was[4] - f.dt)
    // (set down somewhere else, or seen for the first time: that says nothing about how fast they run)
    if (!(dx * dx + dz * dz < ACTION.cut * ACTION.cut)) return
    const dt = Math.min(f.dt, ACTION.tick)
    const k = 1 - Math.exp(-f.dt / ACTION.read)
    was[2] += (dx / dt - was[2]) * k
    was[3] += (dz / dt - was[3]) * k
  }

  private wish(f: Frame): void {
    const { to, was } = this
    const { run, strafe, cast } = ACTION
    const own = f.live ? (1 - ramp(ACTION.filmed[0], ACTION.filmed[1], f.off)) * ramp(ACTION.room[0], ACTION.room[1], f.dist) : 0
    const focus = Math.max(was[4] > 0 ? cast.thrown : 0, f.charge >= 0 ? cast.charge + (1 - cast.charge) * Math.min(1, f.charge) : 0)
    const side = was[3] * Math.sin(f.yaw) - was[2] * Math.cos(f.yaw)
    const swing = ramp(strafe.speed[0], strafe.speed[1], Math.abs(side)) * (1 - cast.calmStrafe * focus)
    to[RUN] = own * ramp(run.speed[0], run.speed[1], Math.sqrt(was[2] * was[2] + was[3] * was[3])) * (1 - ramp(run.high[0], run.high[1], f.y)) * (1 - cast.calmRun * focus)
    to[SIDE] = own * (side < 0 ? -swing : swing)
    to[FOCUS] = own * focus
  }

  /** Critically damped: starts and ends softly, never goes past its goal, and is the same at 30 and at 120 frames a second. */
  private spring(dt: number): void {
    const { at, speed, to } = this
    for (let i = 0; i < 3; i++) {
      const w = 2 / (Math.abs(to[i]) > Math.abs(at[i]) ? COME[i] : GO[i])
      const e = Math.exp(-w * dt)
      const gap = at[i] - to[i]
      const k = (speed[i] + w * gap) * dt
      at[i] = to[i] + (gap + k) * e
      speed[i] = (speed[i] - w * k) * e
    }
  }

  private shift(f: Frame): void {
    const { at } = this
    const { run, strafe, cast } = ACTION
    const side = at[SIDE]
    // (upright the game keeps the hero on the middle line: there only the lean is left)
    const wide = 1 - f.upright
    const more = at[RUN] * run.fov * (1 - (1 - run.upright) * f.upright) - at[FOCUS] * cast.fov
    this.fov = more > 0 ? Math.min(more, Math.max(0, ACTION.widest - f.fov)) : more
    // to the right of the picture a turn goes the other way round than yaw counts
    this.turn = -side * strafe.turn * wide
    this.roll = -side * strafe.bank
    const sin = Math.sin(f.yaw)
    const cos = Math.cos(f.yaw)
    const out = side * strafe.out * wide
    const push = at[FOCUS] * cast.push
    const len = Math.sqrt(out * out + push * push)
    const room = eyeRoom(f.near, f.fov + this.fov, f.aspect)
    const k = len > room ? room / len : 1
    this.eyeX = (push * sin - out * cos) * k
    this.eyeZ = (push * cos + out * sin) * k
  }

  /** For checks: how much of each there is now. */
  get info(): { run: number; side: number; focus: number } {
    return { run: this.at[RUN], side: this.at[SIDE], focus: this.at[FOCUS] }
  }
}
