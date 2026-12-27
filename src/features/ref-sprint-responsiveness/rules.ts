// The rules of a responsive sprint (pure: no page, no three.js, no Web Audio): how the Base's pace grows into a sprint, how
// the trunk goes into a cut or a reversal, and which boot has just come down or pushed off. Every number is here.
// Nothing in here is made anew in a tick.
import type { CaptainState } from '../../game/captain.ts'

export const SPRINT = {
  /** the Base only (a match is at its full sprint within a quarter of a second as it is): how fast the pace asked for
   *  grows on top of the walker's own ramp (m/s each second): gently out of the walk, then with everything past a jog */
  ramp: { ease: 1.5, burst: 8, from: 2.4, to: 3.8 },
  /** the stick is over far enough to mean it (0..1) */
  stick: 0.2,
  /** the body is told which way the stick points for so long after it last really moved (s): through the standstill in the
   *  middle of a reversal, but not for ever at a wall. Slower than `moving` (m/s) is no movement */
  heard: 0.25,
  moving: 0.5,
  cut: {
    /** radians the trunk leans the way the feet have to push, at the sharpest; how far the chest leads into the turn */
    lean: 0.15,
    lead: 0.2,
    /** none at a walk, all of it at a run (m/s) */
    speed: [2.8, 5],
    /** seconds: it goes in at once, comes out of it more slowly, and the speed it cut from is remembered */
    into: 0.055,
    out: 0.13,
    remember: 0.4,
    /** a turn at least this sharp (radians) digs the outer foot in, once in so many seconds */
    dig: 1.2,
    rest: 0.45,
  },
  foot: {
    /** slower than this the feet only shuffle; from here on they run; from here on they push off with everything (m/s) */
    still: 0.6,
    run: 2.6,
    sprint: 4.6,
    /** seconds between two steps of one boot, at least */
    rest: 0.14,
    /** ... and metres */
    apart: 0.25,
    /** how many push-offs after the start of a sprint throw up the most */
    launch: 2,
  },
  /** the game's own dust waits for the boots while they were seen to come down so lately (s) */
  seen: 0.7,
} as const

const ramp = (x: number, a: number, b: number): number => {
  const u = (x - a) / (b - a)
  return u > 0 ? (u < 1 ? u : 1) : 0
}
const smooth = (u: number): number => u * u * (3 - 2 * u)

/** The Base's pace after `dt` seconds more of asking for a sprint, never past `top`: a walk grows into a jog, the jog
 *  breaks into a sprint. The walker's own ramp comes on top. */
export function hurryUp(pace: number, top: number, dt: number): number {
  if (pace >= top) return pace
  const R = SPRINT.ramp
  const next = pace + (R.ease + (R.burst - R.ease) * smooth(ramp(pace, R.from, R.to))) * dt
  return next < top ? next : top
}

/** Do the legs have the body to themselves? A blow, a guard, a dodge, a jump or a fall is its own clip and nothing else. */
export function free(state: string, s: CaptainState): boolean {
  return s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching && !s.charging && !s.blocking &&
    !s.stunned && !s.staggered && s.comboStep < 0 && s.downT < 0 && s.dashT < 0 &&
    (state === 'loco' || state === 'start' || state === 'stop' || state === 'pivot' || state === 'idle')
}

/** What a tick of running is told: the way it goes and the way it wants to (m/s and a unit vector, world), its facing. */
export interface Run {
  vx: number
  vz: number
  wishX: number
  wishZ: number
  yaw: number
}

/**
 * The trunk in a cut. The feet have to push the way from where the body is going to where it wants to go; the trunk goes
 * that way with them: into a turn, and on a reversal back over the planted foot. The chest turns into it before the hips.
 * It is there within three frames, and nothing of it is left on somebody who runs straight on.
 */
export class Cut {
  /** radians the trunk leans, along the world's x and z, and turns to its left */
  x = 0
  z = 0
  twist = 0
  /** a hard cut began in this tick: how hard (0..1) */
  dig = 0
  private ux = 0
  private uz = 1
  private fast = 0
  private rest = 0

  reset(): void {
    this.x = this.z = this.twist = this.dig = this.fast = this.rest = 0
  }

  get still(): boolean {
    return this.x === 0 && this.z === 0 && this.twist === 0
  }

  /** `on`: the legs have the body to themselves. If not, what is there fades. */
  step(dt: number, r: Run, on: boolean): void {
    const C = SPRINT.cut
    const { vx, vz, wishX, wishZ } = r
    const v = Math.sqrt(vx * vx + vz * vz)
    // (in the middle of a reversal it stands for a moment: it still knows which way it came, and how fast)
    if (v > SPRINT.moving) {
      this.ux = vx / v
      this.uz = vz / v
    }
    const slower = this.fast - (dt * C.speed[1]) / C.remember
    this.fast = v > slower ? v : slower
    this.rest -= dt
    this.dig = 0
    let toX = 0
    let toZ = 0
    let turn = 0
    const wish = Math.sqrt(wishX * wishX + wishZ * wishZ)
    if (on && wish > SPRINT.stick) {
      const k = smooth(ramp(this.fast, C.speed[0], C.speed[1]))
      const wx = wishX / wish
      const wz = wishZ / wish
      const { ux, uz } = this
      // half the way from one unit vector to the other: as long as the sine of half the turn
      toX = (wx - ux) * 0.5 * C.lean * k
      toZ = (wz - uz) * 0.5 * C.lean * k
      const sin = Math.sin(r.yaw)
      const cos = Math.cos(r.yaw)
      const left = wx * cos - wz * sin
      const ahead = wx * sin + wz * cos
      // (straight behind it, neither side is nearer: the hips decide, the chest does not guess)
      turn = left * (ahead < 0 ? 1 + ahead : 1) * C.lead * k
      if (this.rest <= 0 && k > 0.5 && wx * ux + wz * uz < Math.cos(C.dig)) {
        this.dig = k
        this.rest = C.rest
      }
    }
    const more = toX * toX + toZ * toZ > this.x * this.x + this.z * this.z
    const a = 1 - Math.exp(-dt / (more ? C.into : C.out))
    this.x += (toX - this.x) * a
    this.z += (toZ - this.z) * a
    const b = 1 - Math.exp(-dt / (turn * turn > this.twist * this.twist ? C.into : C.out))
    this.twist += (turn - this.twist) * b
    // (over is over, and not a number that goes on getting smaller)
    if (toX === 0 && toZ === 0 && turn === 0 && this.x * this.x + this.z * this.z + this.twist * this.twist < 1e-7) this.x = this.z = this.twist = 0
  }
}

/** One boot: 1 in the tick in which it comes down, -1 in the one in which it pushes off, else 0. At a walk the library lets
 *  go of a boot while it rolls over its ball and takes hold of it again: that is the same step still. */
export class Boot {
  private down = true
  /** it has come down and not pushed off yet */
  private trod = true
  private since = 0
  /** where it came down last */
  private x = Infinity
  private z = Infinity

  get stands(): boolean {
    return this.down
  }

  /** `x`, `z`: where it is (m, world). */
  step(dt: number, stands: boolean, x: number, z: number): -1 | 0 | 1 {
    this.since += dt
    if (stands === this.down) return 0
    this.down = stands
    if (!stands) {
      if (!this.trod) return 0
      this.trod = false
      return -1
    }
    const dx = x - this.x
    const dz = z - this.z
    if (this.since < SPRINT.foot.rest || dx * dx + dz * dz < SPRINT.foot.apart * SPRINT.foot.apart) return 0
    this.since = 0
    this.x = x
    this.z = z
    this.trod = true
    return 1
  }

  /** It stands, whatever it did before. */
  reset(): void {
    this.down = this.trod = true
    this.since = 0
    this.x = this.z = Infinity
  }
}

export type Beat = 'walk' | 'plant' | 'drive'

/** What is heard of a boot that came down (1) or pushed off (-1) at `v` m/s: a soft heel at a walk, a firm one at a run, and
 *  at a sprint, where both feet leave the ground, the push that throws the body into the air. */
export function beatOf(step: -1 | 0 | 1, v: number): Beat | null {
  const F = SPRINT.foot
  if (step === 0 || v < F.still) return null
  if (step > 0) return v < F.run ? 'walk' : 'plant'
  return v < F.sprint ? null : 'drive'
}

/** ... and how loud (0..1). */
export function loudness(beat: Beat, v: number): number {
  const F = SPRINT.foot
  if (beat === 'walk') return 0.22 + 0.16 * ramp(v, F.still, F.run)
  if (beat === 'plant') return 0.42 + 0.33 * ramp(v, F.run, F.sprint)
  return 0.62 + 0.38 * ramp(v, F.sprint, 6.9)
}
