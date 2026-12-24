// Far units are updated less often; near ones every frame. Pure, and nothing is allocated after the start.
//
//   const dt2 = throttle.due(i, squad.x, squad.z)
//   if (dt2 > 0) stepSquad(squad, dt2)   // dt2: all the time since its last update, so nobody falls behind
//
// Each unit's turn is offset, so a hundred far units share the frames between them instead of all waking in one.

export const THROTTLE = {
  /** [up to this many m from the camera, seconds between updates]; the first two are smooth.ts `animInterval`'s */
  bands: [[22, 0], [40, 1 / 30], [80, 1 / 15], [Infinity, 1 / 8]] as readonly (readonly [number, number])[],
  /** out of view: this many times as long, and at least `unseen` s (never slower than `longest`) */
  hidden: 2,
  unseen: 1 / 15,
  longest: 0.5,
} as const

/** Seconds between two updates of a unit `d` m away. `slower`: load.ts. */
export function updateInterval(d: number, seen = true, slower = 1): number {
  let every = 0
  for (const [to, s] of THROTTLE.bands) {
    every = s
    if (d <= to) break
  }
  if (!seen) every = Math.max(THROTTLE.unseen, every * THROTTLE.hidden)
  return Math.min(THROTTLE.longest, every * slower)
}

export class UpdateThrottle {
  /** updates given and held back since the last `begin` */
  ran = 0
  held = 0
  private readonly owed: Float32Array
  private readonly wait: Float32Array
  /** 1: this unit's turns are already spread out */
  private readonly spread: Uint8Array
  private dt = 0
  private x = 0
  private z = 0
  private slower = 1

  constructor(units: number) {
    this.owed = new Float32Array(units)
    this.wait = new Float32Array(units)
    this.spread = new Uint8Array(units)
  }

  /** A frame of `dt` s with the camera at (x, z). */
  begin(dt: number, x: number, z: number, slower = 1): void {
    this.dt = dt > 0 ? dt : 0
    this.x = x
    this.z = z
    this.slower = slower
    this.ran = this.held = 0
  }

  /** Seconds to step unit `i` by now, or 0: not its turn. Ask once a frame for each living unit. */
  due(i: number, x: number, z: number, seen = true): number {
    const owed = (this.owed[i] += this.dt)
    const every = updateInterval(Math.hypot(x - this.x, z - this.z), seen, this.slower)
    if (every === 0) {
      this.spread[i] = 0
      return this.give(i, owed)
    }
    if (!this.spread[i]) {
      this.spread[i] = 1
      this.wait[i] = every * ((i * 0.618034) % 1)
    }
    const wait = Math.min(this.wait[i], every) - this.dt
    if (wait > 1e-6) {
      this.wait[i] = wait
      this.held++
      return 0
    }
    // (the rest carries over, so the pace holds whatever the frame rate; never more than a turn behind)
    this.wait[i] = Math.max(0, wait + every)
    return this.give(i, owed)
  }

  /** Struck, ordered, or a new unit in this slot: it is stepped in the next frame wherever it is. */
  wake(i: number): void {
    this.wait[i] = 0
    this.spread[i] = 1
  }

  /** A new unit takes slot `i`: it owes no time. */
  reset(i: number): void {
    this.owed[i] = 0
    this.wake(i)
  }

  private give(i: number, owed: number): number {
    this.owed[i] = 0
    this.ran++
    return owed
  }
}
