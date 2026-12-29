// The hips' way up and down over one step of a sprint, as one curve without corners. Pure.
import { clamp01, ramp } from '../../game/motion-math.ts'

export const BOUNCE = {
  /** How far up the hips are, of the whole rise, as a boot leaves the ground and as the next one lands. The leg behind is
   *  nearly straight at push-off, so there is no more to be had there. */
  off: 0.23,
  land: 0.27,
  /** The speed at both, against the mean speed of the way to the top. */
  steep: 1.4,
  /** A step that rises less than this (m) has no flight in it, and is left alone. */
  least: 0.08,
  /** Seconds to join a steady sprint, and to let go of it. */
  join: 0.2,
  leave: 0.045,
}

/** When in the step (0 to 0.5 of a stride) the airborne layer lets the next boot down: its own number (`flight.ts`). */
export const landsAt = (duty: number): number => 0.035 * ramp(duty, 0.27, 0.2)

/** From `a` to `b` in `t` 0..1, leaving with the slope `p` and arriving with `q` (both over the whole of `t`). */
function hermite(t: number, a: number, b: number, p: number, q: number): number {
  const s = 1 - t
  return s * s * (a * (1 + 2 * t) + p * t) + t * t * (b * (3 - 2 * t) - q * s)
}

/** 0 at the lowest (the middle of the stand) to 1 at the top of the flight. `phase` of the stride, `duty` how much of it a
 *  boot stands for. The same number and the same slope on both sides of every join. */
export function rise(phase: number, duty: number): number {
  const down = landsAt(duty)
  const low = (down + duty) / 2 + 0.01
  const top = (duty + 0.5 + down) / 2
  let s = phase % 0.5
  if (s < low) s += 0.5
  const steep = BOUNCE.steep
  // (a slope past three times the mean of a stretch would overshoot in it)
  const up = Math.min((steep * (1 - BOUNCE.off)) / (top - duty), (2.8 * BOUNCE.off) / (duty - low))
  const fall = Math.min((steep * (1 - BOUNCE.land)) / (0.5 + down - top), (2.8 * BOUNCE.land) / (low - down))
  let v: number
  if (s < duty) v = hermite((s - low) / (duty - low), 0, BOUNCE.off, 0, up * (duty - low))
  else if (s < top) v = hermite((s - duty) / (top - duty), BOUNCE.off, 1, up * (top - duty), 0)
  else if (s < 0.5 + down) v = hermite((s - top) / (0.5 + down - top), 1, BOUNCE.land, 0, -fall * (0.5 + down - top))
  else v = hermite((s - 0.5 - down) / (low - down), BOUNCE.land, 0, -fall * (low - down), 0)
  return clamp01(v)
}

/** Keeps the highest and lowest the hips were in the step before, so that the curve has the runner's own rise, whoever
 *  they are and however fast. */
export class Range {
  top = 0
  low = 0
  private hi = -Infinity
  private lo = Infinity
  private count = 0
  private half = -1
  ready = false

  reset(): void {
    this.hi = -Infinity
    this.lo = Infinity
    this.count = 0
    this.half = -1
    this.ready = false
  }

  see(phase: number, height: number): void {
    const half = phase < 0.5 ? 0 : 1
    if (half !== this.half) {
      // the step that was under way at the start is not a whole one
      if (this.half >= 0 && this.count >= 5) {
        const k = this.ready ? 0.5 : 1
        this.top += (this.hi - this.top) * k
        this.low += (this.lo - this.low) * k
        this.ready = true
      }
      this.count = this.half < 0 ? -99 : 0
      this.half = half
      this.hi = -Infinity
      this.lo = Infinity
    }
    this.count++
    if (height > this.hi) this.hi = height
    if (height < this.lo) this.lo = height
  }
}
