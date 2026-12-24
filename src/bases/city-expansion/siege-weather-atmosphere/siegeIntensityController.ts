// How hard the siege presses, 0 (peace) .. 1, and the gusts that come with it. Pure: no three.js.
import { clamp } from '../../core/index.ts'

export const SIEGE_EASE = {
  /** Seconds to come most of the way (about 95%): a wave rolls in quicker than the calm comes back. */
  rise: 3.5,
  fall: 8,
  /** Closer than this it is there. */
  snap: 0.0005,
  /** Gusts a minute, at peace and at the height of it. */
  gusts: [5, 13],
} as const

/** `value` as an intensity; `fallback` for anything that is not a number. */
export function asIntensity(value: number, fallback = 0): number {
  return Number.isNaN(value) || typeof value !== 'number' ? fallback : clamp(value, 0, 1)
}

export class SiegeIntensityController {
  private goal = 0
  private now = 0
  private phase: number

  /** `seed` moves the gusts, so two cities do not blow in step. */
  constructor(seed = 1, start = 0) {
    this.phase = (Math.abs(seed) % 97) * 0.377
    this.set(start, true)
  }

  /** Where it is going. */
  get target(): number {
    return this.goal
  }

  /** Where it is now. */
  get level(): number {
    return this.now
  }

  /** Can be called every frame: it eases there by itself. `atOnce` jumps (a city shown for the first time). */
  set(intensity: number, atOnce = false): void {
    this.goal = asIntensity(intensity, this.goal)
    if (atOnce) this.now = this.goal
  }

  /** The same after a second whatever the frame rate. */
  update(dt: number): number {
    if (!(dt > 0)) return this.now
    const gap = this.goal - this.now
    const time = gap > 0 ? SIEGE_EASE.rise : SIEGE_EASE.fall
    this.now = Math.abs(gap) < SIEGE_EASE.snap ? this.goal : this.goal - gap * Math.exp((-3 * dt) / time)
    const perMinute = SIEGE_EASE.gusts[0] + (SIEGE_EASE.gusts[1] - SIEGE_EASE.gusts[0]) * this.now
    this.phase += (dt * perMinute * Math.PI * 2) / 60
    return this.now
  }

  /** The gust blowing now, 0..1: slow swells of uneven strength, never quite regular. */
  get gust(): number {
    const p = this.phase
    const swell = 0.5 + 0.5 * Math.sin(p)
    const uneven = 0.65 + 0.35 * Math.sin(p * 0.37 + 1.3)
    return swell * swell * uneven
  }
}
