import { MathUtils } from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { FaceClock } from '../hero-facial-expressions/mood.ts'

/** A fast sweep, one closed frame even at 30 Hz, then a gentler release. */
export function closure(t: number): number {
  return MathUtils.smoothstep(t, 0, 0.045) * (1 - MathUtils.smoothstep(t, 0.079, 0.14))
}

/** Use the face's existing seeded blink starts (including startle), gaze
 * targets and mood. Only change how the lids and gaze reach their targets. */
export class Eyes {
  private readonly doubles = new Uint8Array(64)
  private readonly lid: number
  private readonly lift: number
  private count = 0
  private elapsed = 1
  private repeat = false
  private yaw = 0
  private pitch = 0
  private upper = 0.1
  private lower = 0

  constructor(seed: number, rig: string) {
    const random = makeRng(seed)
    for (let i = 0; i < this.doubles.length; i++) this.doubles[i] = random() < 0.15 ? 1 : 0
    // At the pupil the two narrower sculpts already cover much of the
    // upper iris. On the wider eyes bring the lower margin up as well.
    this.lid = rig.startsWith('earth') ? 0.015 : rig.startsWith('water') ? 0.05 : 0.16
    this.lift = rig.startsWith('air') ? 0.27 : rig.startsWith('earth') ? 0.1 : 0.2
  }

  step(clock: FaceClock, dt: number, quiet: boolean): void {
    const w = clock.weights
    if (clock.blinks !== this.count) {
      this.count = clock.blinks
      this.elapsed = 0
      this.repeat = !quiet && clock.mood !== 'flinch' && !!this.doubles[this.count % this.doubles.length]
    } else this.elapsed += dt
    const blink = closure(this.elapsed) + (this.repeat ? closure(this.elapsed - 0.25) : 0)

    // Undo just the clock's lid interpolation. When completely shut the
    // resting aperture is undefined, so keep its last measurable value.
    if (clock.blink < 0.99) {
      this.upper = (w.lid - clock.blink) / (1 - clock.blink) + w.pitch * 1.5
      this.lower = w.lower / Math.max(0.001, 1 - w.lid)
    }
    const k = 1 - Math.exp(-dt * 9)
    this.yaw += (w.yaw - this.yaw) * k
    this.pitch += (w.pitch - this.pitch) * k
    const still = quiet || clock.mood === 'out'
    w.yaw = still ? 0 : this.yaw
    w.pitch = still ? 0 : this.pitch
    // Remap the calm lid (0.1) while preserving a fully shut expression.
    const rest = MathUtils.clamp(1 - (1 - this.upper) * (1 - this.lid) / 0.9 - w.pitch * 1.5, 0, 1)
    w.lid = rest + (1 - rest) * blink
    w.lower = (this.lift + (1 - this.lift) * this.lower) * (1 - w.lid)
  }
}
