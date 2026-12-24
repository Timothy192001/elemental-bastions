// One hanging piece (a panel of a robe, a hem, a cloak, a lock of hair): two springs, one away from the body and one
// along it. It is told where its loose end would be if it were stiff; from how that end is carried (a run, a jump, a
// flip, a kick: all the same to it) and from the air it works out how far it swings. Pure; no three.js.

import { MOTION, STRANDS, type StrandKind, type StrandPreset } from './presets.ts'
import { clampSpring, makeSpring, softLimit, stepSpring } from './spring.ts'

export type Vec = ArrayLike<number>
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export class Strand {
  readonly kind: StrandKind
  readonly preset: StrandPreset
  private readonly weight: number
  /** the swing away from the body (below 0: toward it), and along it */
  readonly out = makeSpring()
  readonly side = makeSpring()
  private began = false
  private t: number
  private readonly at = [0, 0, 0]
  private readonly vel = [0, 0, 0]
  private readonly force = [0, 0, 0]

  constructor(kind: StrandKind, weight = 1, phase = 0) {
    this.kind = kind
    this.weight = weight
    this.preset = STRANDS[kind]
    this.t = phase
  }

  /** At rest, wherever it is told it is next. */
  reset(): void {
    this.began = false
    this.out.x = this.out.v = this.side.x = this.side.v = 0
    this.vel.fill(0)
  }

  /**
   * `end`: the stiff end in the world (m); `out`, `side`, `down`: unit vectors in the world, away from the body, along
   * it, and the way it hangs; `air`: the wind there (m/s). `size`: how many metres of the world one of the body's is.
   */
  step(dt: number, end: Vec, out: Vec, side: Vec, down: Vec, air: Vec, size = 1): void {
    if (!(dt > 0)) return
    const { at, vel, force, preset: P } = this
    const known = Number.isFinite(end[0] + end[1] + end[2])
    const far = Math.hypot(end[0] - at[0], end[1] - at[1], end[2] - at[2])
    if (!known || !this.began || dt > MOTION.pause || far > (MOTION.leap + MOTION.leapSpeed * dt) * size) {
      this.reset()
      if (!known) return
      this.began = true
      for (let i = 0; i < 3; i++) at[i] = end[i]
      return
    }
    this.t += dt
    const k = 1 - Math.exp(-dt / MOTION.ease)
    let push = 0
    for (let i = 0; i < 3; i++) {
      const dv = ((end[i] - at[i]) / dt / size - vel[i]) * k
      at[i] = end[i]
      vel[i] += dv
      force[i] = -dv / dt
      push += force[i] * force[i]
    }
    // what carries it leaves it behind, and it is slowed by the air it is pulled through
    const cut = Math.min(1, MOTION.pushMost / Math.max(1e-6, Math.sqrt(push))) * P.inertia
    let wind = 0
    for (let i = 0; i < 3; i++) {
      const a = air[i] - vel[i]
      wind += a * a
      force[i] = force[i] * cut + a * (P.drag / this.weight)
    }
    // pushed up along itself (air from below in a fall, a landing) it can only flare; pulled down it hangs straight
    const flare = Math.max(0, -dot(force, down)) * MOTION.flare
    // upside down it falls the other way
    force[1] -= P.sag * (1 + down[1])
    const w = this.t * Math.PI * 2
    const beat = Math.min(12, Math.sqrt(wind)) * (P.flutter / this.weight)
    const flap = beat * (0.65 * Math.sin(w * 1.1) + 0.35 * Math.sin(w * 2.7 + 1.3))
    const speed = P.speed / Math.sqrt(this.weight)
    stepSpring(this.out, softLimit(dot(force, out) + flare + Math.abs(flap), -P.into, P.out), speed, P.damp, dt)
    stepSpring(this.side, softLimit(dot(force, side) + flap, -P.side, P.side), speed, P.damp, dt)
    clampSpring(this.out, -P.into, P.out)
    clampSpring(this.side, -P.side, P.side)
  }
}
