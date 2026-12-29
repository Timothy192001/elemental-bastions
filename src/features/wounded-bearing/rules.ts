// How badly hurt a fighter is, and how much of it their body shows right now. Pure: tests/wounded-bearing.vitest.ts.
import { ramp } from '../../game/motion-math.ts'

export const WOUND = {
  /** the share of health at which it begins to show, and at which it shows in full */
  health: [0.45, 0.18],
  /** seconds (time constants) in which a wound settles into the body, and in which one that was healed lets go */
  settle: 0.45,
  heal: 0.8,
  /** faster than this (m/s) the stride takes the body back; from the second number on all of it */
  speed: [1.7, 3.2],
  /** ... and any move takes it back at once: time constants of the way out and of the way in again (s) */
  leave: 0.06,
  enter: 0.3,
  /** hips down and to and fro (m), at the worst */
  sink: 0.065,
  sway: 0.014,
  /** the trunk's fold forward, its tip toward the hurt side, and how far the head hangs with it (radians) */
  fold: 0.42,
  tip: 0.12,
  hang: 0.22,
  /** the breath in the ribs and shoulders (radians) */
  ribs: 0.05,
  shoulders: 0.06,
  /** the hand is on the ribs once this much of the wound shows */
  hold: 0.7,
  /** where it lies, from the middle of the ribs: out to its side, ahead and up (leg lengths). On the cloth, not in it: the
   *  trunk is as thick as hero-locomotion-polish's clearance.ts has measured it */
  hand: { out: 0.18, ahead: 0.25, up: 0.02 },
  /** the arm that is not on the ribs keeps its guard, but lower (radians at the shoulder) */
  guard: 0.28,
  /** the face: brows up and in, lids heavy, and the mouth open with each breath out */
  face: { inner: 0.42, knit: 0.2, lid: 0.12, open: [0.05, 0.2] },
} as const

/** 0 = well, 1 = nearly beaten. */
export function woundOf(hp: number, maxHp: number): number {
  if (!(maxHp > 0) || !(hp > 0)) return 0
  return 1 - ramp(hp / maxHp, WOUND.health[1], WOUND.health[0])
}

/** Whether the body has nothing else to do in this state of the library's graph: every blow, block, hit, jump and roll has a name of its own. */
export const atRest = (state: string): boolean => state === 'idle' || state === 'loco'

const near = (now: number, want: number, dt: number, tau: number): number => want + (now - want) * Math.exp(-dt / tau)

export class Bearing {
  /** how badly hurt it feels (0..1), late on `woundOf` */
  hurt = 0
  /** how much of the body is free to show it (0..1) */
  free = 0

  /** `hurt` and `free` together: what is laid on the body. */
  get shown(): number {
    return this.hurt * this.free
  }

  step(dt: number, wound: number, free: boolean, speed: number): void {
    if (!(dt > 0)) return
    this.hurt = near(this.hurt, wound, dt, wound > this.hurt ? WOUND.settle : WOUND.heal)
    if (this.hurt < 0.002 && wound === 0) this.hurt = 0
    const want = free ? 1 - ramp(speed, WOUND.speed[0], WOUND.speed[1]) : 0
    this.free = near(this.free, want, dt, want < this.free ? WOUND.leave : WOUND.enter)
    if (this.free < 0.002 && want === 0) this.free = 0
  }

  reset(): void {
    this.hurt = this.free = 0
  }
}
