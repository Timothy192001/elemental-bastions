// The guard as a body holds it (pure): where both hands stand, how the hips sink and the chest turns side-on; what a blow on
// the guard does to it, the sweep of a parry, and the counter-stance after it: lead palm out, the other fist drawn to the hip.
//
// Hands are measured from the middle between the shoulders, in lengths of the arm (shoulder to wrist), in the figure's own
// space: left +x, up +y, ahead +z. The left hand leads. Angles in radians, the hips' drop in metres of a 1.8 m figure.
import type { FactionId } from '../../core/index.ts'

export type Vec3 = [number, number, number]

/** One way of standing. */
export interface StanceKey {
  lead: Vec3
  rear: Vec3
  /** which way each palm looks */
  leadPalm: Vec3
  rearPalm: Vec3
  /** each hand's fingers: 0 an open blade, 1 a fist */
  leadFist: number
  rearFist: number
  /** the chest turned to its right (the lead shoulder comes forward), bent forward, and the hips' drop */
  twist: number
  pitch: number
  drop: number
}

/** Each element's school of guarding. */
export const GUARDS: Readonly<Record<FactionId, Readonly<StanceKey>>> = {
  // both forearms up like a gate, low and square
  stone: { lead: [0.26, 0.05, 0.6], rear: [-0.32, -0.02, 0.52], leadPalm: [-0.6, 0, -0.8], rearPalm: [0.6, 0, -0.8], leadFist: 1, rearFist: 1, twist: 0.16, pitch: 0.12, drop: 0.07 },
  // fists high and close, ready to go
  flame: { lead: [0.2, -0.02, 0.72], rear: [-0.28, -0.12, 0.42], leadPalm: [-0.9, 0, -0.4], rearPalm: [0.9, 0, -0.3], leadFist: 1, rearFist: 1, twist: 0.34, pitch: 0.1, drop: 0.04 },
  // open hands one over the other, that lead a blow past
  tide: { lead: [0.04, -0.02, 0.76], rear: [-0.06, -0.36, 0.48], leadPalm: [-0.8, 0, 0.6], rearPalm: [0.3, 0.8, 0.5], leadFist: 0, rearFist: 0, twist: 0.38, pitch: 0.05, drop: 0.05 },
  // the long guard: a palm held out to feel the air, the other under the breastbone
  gale: { lead: [0.02, 0.1, 0.84], rear: [-0.1, -0.3, 0.4], leadPalm: [-0.35, 0, 0.95], rearPalm: [0.5, 0.4, 0.75], leadFist: 0, rearFist: 0, twist: 0.46, pitch: 0.0, drop: 0.03 },
}

/** The counter-stance, in every school: a deep front stance behind the lead palm, the fist at the hip. */
export const COUNTER_KEY: Readonly<StanceKey> = {
  lead: [0.06, -0.02, 0.88], rear: [-0.42, -0.72, 0.02], leadPalm: [-0.2, 0, 1], rearPalm: [0.2, 1, 0], leadFist: 0, rearFist: 1, twist: 0.52, pitch: 0.06, drop: 0.08,
}

export const STANCE = {
  /** how quick the guard goes up and comes down, and how quick it turns into the counter-stance (1/s) */
  up: 46,
  down: 15,
  counter: 24,
  /** a blow on the guard: pressed in this far (arm lengths, m, radians), and how fast it is taken up (1/s) */
  brace: { hands: 0.2, drop: 0.05, pitch: -0.14, rate: 26 },
  /** a parry's sweep: this far across and out (arm lengths), the shoulders with it (radians), over so many seconds */
  parry: { across: 0.42, out: 0.12, rise: 0.08, twist: 0.3, time: 0.26, peak: 0.07 },
  /** the breath in a held guard: arm lengths, times a second */
  breath: { hands: 0.012, rate: 0.45 },
} as const

export interface GuardPose extends StanceKey {
  /** how much of all this the body takes on, 0..1 */
  weight: number
}

export function makeGuardPose(): GuardPose {
  return { lead: [0, 0, 0], rear: [0, 0, 0], leadPalm: [0, 0, 1], rearPalm: [0, 0, 1], leadFist: 0, rearFist: 0, twist: 0, pitch: 0, drop: 0, weight: 0 }
}

/** A value on a critically damped spring: no overshoot, and the same whatever the frame rate. */
class Ease {
  x = 0
  private v = 0
  step(to: number, rate: number, dt: number): void {
    const d = this.x - to
    const k = (this.v + rate * d) * dt
    const e = Math.exp(-rate * dt)
    this.x = to + (d + k) * e
    this.v = (this.v - rate * k) * e
  }
  /** Struck: it swings out to about `peak` and comes back (as `step(0, rate, ...)` goes on). */
  kick(peak: number, rate: number): void {
    this.v = Math.max(this.v, peak * rate * Math.E)
  }
  reset(): void {
    this.x = this.v = 0
  }
}

const mix = (a: number, b: number, k: number): number => a + (b - a) * k

export class GuardStance {
  element: FactionId
  private readonly raised = new Ease()
  private readonly counter = new Ease()
  private readonly brace = new Ease()
  private sweepT = 9
  private side = 1
  private time = 0

  constructor(element: FactionId) {
    this.element = element
  }

  /** How far the guard is up, 0..1. */
  get weight(): number {
    return Math.min(1, Math.max(0, this.raised.x))
  }

  step(dt: number, guarding: boolean, countering: boolean): void {
    this.time += dt
    this.sweepT += dt
    // (a parry's sweep is played out even when Block is let go under it)
    const up = guarding || countering || this.sweepT < STANCE.parry.time * 0.6
    this.raised.step(up ? 1 : 0, up ? STANCE.up : STANCE.down, dt)
    this.counter.step(countering ? 1 : 0, STANCE.counter, dt)
    this.brace.step(0, STANCE.brace.rate, dt)
    if (!up && this.raised.x < 0.002) {
      this.raised.reset()
      this.counter.reset()
    }
  }

  /** A blow on the guard, 0..1 hard. */
  blocked(strength = 1): void {
    this.brace.kick(Math.min(1, Math.max(0.3, strength)), STANCE.brace.rate)
  }

  /** A parry, swept to the left (1) or the right (-1). */
  parried(side: number): void {
    this.sweepT = 0
    this.side = side < 0 ? -1 : 1
  }

  clear(): void {
    this.raised.reset()
    this.counter.reset()
    this.brace.reset()
    this.sweepT = 9
  }

  read(out: GuardPose): GuardPose {
    const S = STANCE
    const g = GUARDS[this.element]
    const c = COUNTER_KEY
    const k = Math.min(1, Math.max(0, this.counter.x))
    const breath = Math.sin(this.time * S.breath.rate * Math.PI * 2) * S.breath.hands
    const b = this.brace.x
    const s = sweepAt(this.sweepT)
    for (let i = 0; i < 3; i++) {
      out.lead[i] = mix(g.lead[i], c.lead[i], k)
      out.rear[i] = mix(g.rear[i], c.rear[i], k)
      out.leadPalm[i] = mix(g.leadPalm[i], c.leadPalm[i], k)
      out.rearPalm[i] = mix(g.rearPalm[i], c.rearPalm[i], k)
    }
    out.leadFist = mix(g.leadFist, c.leadFist, k)
    out.rearFist = mix(g.rearFist, c.rearFist, k)
    // the breath lifts the hands, a blow drives them in, a parry carries the lead hand (and a little of the other) across
    out.lead[0] += s * S.parry.across * this.side
    out.lead[1] += breath + Math.abs(s) * S.parry.rise
    out.lead[2] += Math.abs(s) * S.parry.out - b * S.brace.hands
    out.rear[0] += s * S.parry.across * 0.35 * this.side * (1 - k)
    out.rear[1] += breath * 0.7
    out.rear[2] -= b * S.brace.hands * 0.6 * (1 - k)
    out.twist = mix(g.twist, c.twist, k) - s * S.parry.twist * this.side
    out.pitch = mix(g.pitch, c.pitch, k) + b * S.brace.pitch
    out.drop = mix(g.drop, c.drop, k) + b * S.brace.drop
    out.weight = this.weight
    return out
  }
}

/** The sweep of a parry `t` s after it, 0..1: a snap out, an easy way back. */
export function sweepAt(t: number): number {
  const { time, peak } = STANCE.parry
  if (t <= 0 || t >= time) return 0
  if (t < peak) return Math.sin((t / peak) * Math.PI * 0.5)
  const u = 1 - (t - peak) / (time - peak)
  return u * u * (3 - 2 * u)
}
