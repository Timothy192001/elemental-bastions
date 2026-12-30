// The hero in the battle line: every number, the shape of the line around the hero, and the small state machines that read
// what the hero is doing. Pure: no page, no Three, nothing made per call.

export const LINE = {
  /** s between choosing who stands with the hero */
  scan: 0.25,
  /** m: allied soldiers whose own place (where their squad wants them) is this near stand with the hero */
  reach: 13,
  /** ... when the hero is out ahead of the line, or the line presses on */
  help: 24,
  /** ... squads told to Follow Hero */
  follow: 30,
  /** places beside and behind the hero */
  slots: 10,
  /** m between shoulders; closed up when braced; the second rank stands this far back */
  spacing: 1.34,
  braced: 1.06,
  rank: 1.6,
  /** s of the hero's own pace the line is aimed ahead, so that it keeps level and does not trail (at most `leadMost` m) */
  lead: 0.35,
  leadMost: 2,
  /** fastest a soldier runs to keep with the hero (m/s): a soldier's run, below the hero's sprint */
  run: 5.4,
  /** never pulled further back toward the camp than this from their own place (m): the line matches an advance, not a retreat */
  back: 2.5,
  /** how fast (rad/s) the line wheels to face something else */
  turn: 2.4,
  /** a foe this near the hero decides where the line faces (the flank is covered); farther, up to `facing`, it leans that way */
  threat: 7,
  facing: 22,
  /** the share of their pull left to a soldier who has a foe within `melee` m: they fight first */
  melee: 1.7,
  fighting: 0.35,
  /** weight of the pull: share per second it grows and fades */
  rise: 3.2,
  fall: 1.8,

  /** nobody stands inside the hero (m, middle to middle) */
  room: 0.92,
  /** in the way of a hero who moves faster than `speed` m/s: this far ahead and to either side, they step `aside` m */
  path: { ahead: 2.8, wide: 1.05, aside: 1.5, speed: 1.4 },

  /** standing still: slower than `speed` m/s for `after` s, with a foe within `foes` m, the line braces */
  hold: { speed: 0.6, after: 0.8, foes: 28 },

  /** out ahead: fewer than `crowd` allies within `company` m and `ahead` m past the own front (back under `behind`) */
  alone: { company: 4.5, crowd: 2, ahead: 5, behind: 2, lateral: 14, depth: 40, foes: 22 },

  /** an enemy elemental fighter falls: the hero struck them within `credit` s, or stood within `close` m */
  cheer: { near: 20, take: 1.6, press: 4.5, forward: 2.4, credit: 6, close: 7, busy: 2.5 },

  /** foes who go for a hero out ahead: within `reach` m, whose own post is within `leash` m, `most` of them, round the hero */
  foes: { reach: 16, leash: 20, most: 8, ring: 1.25, run: 5 },
  /** enemy elemental fighters (a sibling feature's): within `reach` they come to `keep` m and look for the hero sooner */
  fighters: { reach: 26, keep: 7, look: 0.3 },
  /** the enemy champion walks at a hero out ahead from this far */
  champion: { reach: 26 },

  /** s before the same thing is said again */
  say: { alone: 45, beat: 12 },
} as const

export const SAY = {
  alone: 'You are ahead of the line! Your soldiers are coming.',
  beat: 'An enemy elemental fighter falls! The line surges with you!',
} as const

/** Slot `i`: metres right of the hero (`right`) and back from them (`back`), in the order they are filled. */
const RIGHT = [1, -1, 2, -2, 0.55, -0.55, 3, -3, 1.65, -1.65]
/** 0: the front rank, abreast of the hero; 1: the second, covering the flanks behind */
const ROW = [0, 0, 0, 0, 1, 1, 0, 0, 1, 1]
/** a ragged line, not a parade (m back) */
const STAGGER = [0.12, 0.14, 0.3, 0.28, 0, 0.04, 0.55, 0.5, 0.2, 0.22]

export interface Slot { right: number; back: number }

/** Where slot `i` stands. `press` 0..1: the line surges past the hero. */
export function slotOf(i: number, braced: boolean, press: number, out: Slot): Slot {
  const w = braced ? LINE.braced : LINE.spacing
  out.right = RIGHT[i] * w
  out.back = (ROW[i] ? LINE.rank * (braced ? 0.8 : 1) : 0) + STAGGER[i] * (braced ? 0.3 : 1) - press * LINE.cheer.forward
  return out
}

/** The same sides as the squads' `slotSpot`: (hx, hz) the unit way the line faces. */
export function spotOf(x: number, z: number, hx: number, hz: number, s: Slot, out: { x: number; z: number }): void {
  out.x = x - hx * s.back + hz * s.right
  out.z = z - hz * s.back - hx * s.right
}

/** -pi..pi */
export function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** Turns `from` toward `to` by at most `most` radians. */
export function turnToward(from: number, to: number, most: number): number {
  const d = wrap(to - from)
  return wrap(from + (d > most ? most : d < -most ? -most : d))
}

/** Is the hero out ahead of their own line? With a margin both ways, so it does not flicker. */
export function stillAlone(was: boolean, company: number, past: number, foesNear: boolean): boolean {
  const A = LINE.alone
  if (company >= A.crowd + (was ? 1 : 0)) return false
  if (!foesNear) return false
  return was ? past > A.behind : past > A.ahead
}

/** What the hero does, read from how fast they go: standing (for how long) and how fast, smoothed. */
export class HeroPace {
  x = 0
  z = 0
  vx = 0
  vz = 0
  speed = 0
  still = 0
  private have = false

  /** `dt` s later the hero is at (x, z). A jump (placed elsewhere) is not a pace. */
  step(x: number, z: number, dt: number): void {
    if (!this.have) {
      this.have = true
      this.x = x
      this.z = z
      return
    }
    const dx = x - this.x
    const dz = z - this.z
    this.x = x
    this.z = z
    const jump = dx * dx + dz * dz > 225 * dt * dt
    const k = Math.min(1, dt * 8)
    this.vx += ((jump ? 0 : dx / dt) - this.vx) * k
    this.vz += ((jump ? 0 : dz / dt) - this.vz) * k
    this.speed = Math.sqrt(this.vx * this.vx + this.vz * this.vz)
    this.still = this.speed < LINE.hold.speed ? this.still + dt : 0
  }

  reset(): void {
    this.have = false
    this.vx = this.vz = this.speed = this.still = 0
  }
}
