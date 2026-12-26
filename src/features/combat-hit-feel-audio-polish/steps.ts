// The rules of a footstep (pure): when a boot comes down, how a step sounds at that speed, and which of the game's
// footprints are heard where nobody's boots can be seen. No page, no Web Audio, no three.js. Tests beside it and in
// tests/audio-foley-polish.vitest.ts.
import { TRACKS } from '../../game/tracks.ts'

export const STEP = {
  /** m/s: slower than this the feet only shuffle; from here to here a walk becomes a run; faster is a dash, no step */
  still: 0.6,
  walk: 1.4,
  run: 4.2,
  dash: 13,
  /** s between two steps, whichever foot */
  rest: 0.13,
  /** s in which no step is heard after a landing and after a roll, which have sounds of their own */
  landed: 0.15,
  rolled: 0.42,
  /** the game's footprints without a boot seen coming down before the footprints are heard instead */
  patience: 5,
  /** a boot swings forward at this many times the body's speed, and has come down when it is slower than that */
  swing: 1.4,
  stand: 0.8,
  /** m the body has gone since the game last left a print: further, and it is not on the ground */
  aloft: 1.7,
} as const

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)
const ramp = (v: number, from: number, to: number): number => clamp01((v - from) / (to - from))
const mix = (a: number, b: number, k: number): number => a + (b - a) * k

/** How one step sounds. `step`, `armour` and `cloth` are the game's own layers (footsteps.ts), the rest are foley.ts's. */
export interface Tread {
  step: number
  armour: number
  cloth: number
  /** the sole rolling off the heel: how loud, and s after it */
  roll: number
  rollAt: number
  /** the hard edge of a foot that comes down running */
  tap: number
  /** the toes driving off at a sprint, and s after the foot came down */
  push: number
  pushAt: number
}
export const newTread = (): Tread => ({ step: 0, armour: 0, cloth: 0, roll: 0, rollAt: 0, tap: 0, push: 0, pushAt: 0 })

/** Seconds from one fall of a foot to the next of the same foot: how often somebody steps at `v` m/s. */
export const cycleAt = (v: number): number => (Math.max(STEP.still, v) + 1.35) / (1.85 * Math.max(STEP.still, v))

/** A slow walk is a soft heel and, well after it, the toes; the faster, the more they are one, until a run is a single
 *  crisp fall. All of it is gradual: no speed at which the sound jumps. */
export function treadAt(v: number, sprint: boolean, out: Tread): Tread {
  const run = ramp(v, STEP.walk, STEP.run)
  out.step = sprint ? 1.2 : mix(0.4, 1, run)
  out.armour = sprint ? 0.85 : mix(0.06, 0.5, run)
  out.cloth = sprint ? 0.65 : mix(0, 0.35, run)
  out.roll = 0.8 * (1 - ramp(v, 1.8, 3.2))
  // (from the heel to a flat foot is an eighth of the way round)
  out.rollAt = Math.min(0.2, 0.125 * cycleAt(v))
  out.tap = sprint ? 1 : 0.75 * run * run
  out.push = sprint ? 0.7 : 0
  out.pushAt = 0.075
  return out
}

/** One boot, by where it is over the ground: while it swings it is faster than the body, once it has come down it stands
 *  still and the body goes on over it. So nobody has to ask how high the ground is, which is not cheap. */
export class Contact {
  private x = NaN
  private z = NaN
  private swings = false

  /** (x, z): where the ball of the foot is now; `v`: how fast the body goes (m/s). True in the moment it comes down. */
  step(dt: number, x: number, z: number, v: number): boolean {
    const dx = x - this.x
    const dz = z - this.z
    this.x = x
    this.z = z
    const k = Math.sqrt(dx * dx + dz * dz) / (dt * v)
    if (k > STEP.swing) this.swings = true
    else if (this.swings && k < STEP.stand) {
      this.swings = false
      return true
    }
    return false
  }

  reset(): void {
    this.x = this.z = NaN
    this.swings = false
  }
}

/** Every how many of the game's footprints (one in 0.8 m, however fast) a foot really falls. */
export const everyAt = (v: number): number => {
  // (the legs of the game step a little quicker than a person's would: measured on them)
  const long = 0.85 * ((v * cycleAt(v)) / 2)
  return v > STEP.still ? Math.max(1, Math.min(4, Math.round(long / TRACKS.stride))) : 1
}

/** Who walks is not said with a footprint, only where: a print a stride from another one is the same walker's. */
export class Prints {
  private readonly x: Float64Array
  private readonly z: Float64Array
  private readonly at: Float64Array
  private readonly left: Uint8Array

  constructor(walkers: number) {
    this.x = new Float64Array(walkers)
    this.z = new Float64Array(walkers)
    this.at = new Float64Array(walkers).fill(-99)
    this.left = new Uint8Array(walkers)
  }

  /** True when this one is a step to be heard. `now` in seconds. */
  heard(x: number, z: number, now: number): boolean {
    let who = -1
    let off = 0.4
    let oldest = 0
    let d = 0
    for (let i = 0; i < this.at.length; i++) {
      if (this.at[i] < this.at[oldest]) oldest = i
      if (now - this.at[i] > 0.9) continue
      const dx = x - this.x[i]
      const dz = z - this.z[i]
      const far = Math.sqrt(dx * dx + dz * dz)
      const miss = Math.abs(far - TRACKS.stride)
      if (miss < off) {
        off = miss
        who = i
        d = far
      }
    }
    const known = who >= 0
    const i = known ? who : oldest
    const v = known ? Math.min(STEP.dash, d / Math.max(1e-3, now - this.at[i])) : 0
    this.x[i] = x
    this.z[i] = z
    this.at[i] = now
    if (known && this.left[i] > 0) {
      this.left[i]--
      return false
    }
    this.left[i] = everyAt(v) - 1
    return true
  }

  clear(): void {
    this.at.fill(-99)
    this.left.fill(0)
  }
}
