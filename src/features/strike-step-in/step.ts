// The back foot of a fighter whose blow carries them in (pure). It used to be carried along with the body, flat on the floor and
// at the body's own 14 to 17 m/s. Now it is what they push off from: it stays where it stands until its leg is long, then
// trails behind clear of the floor, and comes down as the way in ends.
import { GAIT, LEGS, LEG_BONES, type Legs, type LegsWant } from '../../game/motion-legs.ts'
import { springTo, type Spring } from '../../game/motion-math.ts'
import type { RigRest } from '../../game/motion-rig.ts'

export const STEP_IN = {
  /** how long the back leg gets before its foot comes away (share of its length; `solveLeg` holds back from here on) */
  reach: 0.955,
  /** how high the foot trails (m) */
  high: 0.09,
  /** ... gaining on the body meanwhile (m/s), up to this near (level, share of the leg) */
  gain: 2.2,
  near: 0.42,
  /** seconds in which it is up, and in which it is down again */
  up: 0.028,
  down: 0.04,
  /** how high the front foot goes at the least (m) */
  front: 0.07,
  /** a foot lower than this is down again (m) */
  low: 0.004,
} as const

/** What is read of `Legs` and its feet (private there; the test says so if it changes). */
export interface Foot {
  held: boolean
  /** a step of the library's own: how far along (-1: none) */
  p: number
  x: number
  z: number
  readonly ox: Spring
  readonly oz: Spring
  readonly oy: Spring
  readonly hang: Spring
}
export interface Stand {
  readonly feet: readonly Foot[]
  readonly rest: RigRest
  readonly j: { readonly pos: Float32Array }
  /** where the figure stands (world) */
  readonly px: number
  readonly pz: number
  readonly now: { dt: number; cs: number; sn: number; vx: number; vz: number; carried: number }
}
export const standOf = (legs: Legs): Stand => legs as unknown as Stand

/** How far ahead of the other foot this one is, along the way the body goes (m times m/s: only its sign counts). */
export function ahead({ feet, now }: Stand, i: number): number {
  const f = feet[i]
  const g = feet[1 - i]
  return (f.x - g.x) * now.vx + (f.z - g.z) * now.vz
}

/** Is this foot the one to push off from, or not down again yet? The clip has it on the floor, the body is carried away from it.
 *  (Whoever strikes while they run has a stride of their own.) */
export function pushesOff(legs: Stand, i: number, w: LegsWant, sole: number): boolean {
  return w.kind !== GAIT && (legs.now.carried > LEGS.carried || legs.feet[i].oy.x > STEP_IN.low) && w.down[i] >= LEGS.off && sole <= 0.13 && ahead(legs, i) < 0
}

/** One tick of that foot, in place of `Legs.hold`. */
export function trail(legs: Stand, i: number): void {
  const { rest, now } = legs
  const P = legs.j.pos
  const { dt, cs, sn } = now
  const f = legs.feet[i]
  const b = LEG_BONES[i]
  const o = b.thigh * 3
  const a = b.foot * 3
  const c = b.ball * 3
  const going = now.carried > LEGS.carried
  let up = 0
  if (going) {
    // from the hip to where the ankle is with the ball on its spot (figure space, level)
    const ex = f.x - legs.px
    const ez = f.z - legs.pz
    const x = ex * cs - ez * sn + P[a] - P[c] - P[o]
    const z = ex * sn + ez * cs + P[a + 2] - P[c + 2] - P[o + 2]
    const far = Math.sqrt(x * x + z * z)
    const y = P[o + 1] - rest.ankle - f.oy.x
    const long = rest.leg * STEP_IN.reach
    let most = Math.sqrt(Math.max(0.04, long * long - y * y))
    if (f.oy.x > STEP_IN.low) {
      // in the air it also comes up under the body again, or it would land further back than the leg can stand
      const bx = x + (now.vx * cs - now.vz * sn) * dt
      const bz = z + (now.vx * sn + now.vz * cs) * dt
      most = Math.min(most, Math.max(rest.leg * STEP_IN.near, Math.sqrt(bx * bx + bz * bz) - STEP_IN.gain * dt))
    }
    const gone = far - most
    if (gone > 0) {
      const k = gone / far
      f.x -= (x * cs + z * sn) * k
      f.z -= (z * cs - x * sn) * k
      // (over what the clip has it at)
      up = Math.max(0, STEP_IN.high + rest.ball - P[c + 1])
    }
  }
  springTo(f.oy, up, up > 0 ? STEP_IN.up : STEP_IN.down, dt)
  // (a standing foot that hangs in the air is brought down: this one hangs on purpose)
  f.hang.x = f.hang.v = 0
}

/** The front foot: thrown forward over the floor, not pushed along it. Its height only, once a tick, before `Legs.aim`. */
export function swing(legs: Stand, i: number): void {
  const f = legs.feet[i]
  const { now, rest } = legs
  if (f.held) return
  if (now.carried > LEGS.carried) {
    // (a step of the library's own ends on the floor)
    const lack = (STEP_IN.front + rest.ball - legs.j.pos[LEG_BONES[i].ball * 3 + 1]) * (f.p < 0 ? 1 : Math.min(1, 6 * f.p * (1 - f.p)))
    if (lack > f.oy.x) springTo(f.oy, lack, STEP_IN.up, now.dt)
  } else if (f.p < 0 && f.oy.x > STEP_IN.low && f.ox.x * f.ox.x + f.oz.x * f.oz.x < LEGS.near * LEGS.near) springTo(f.oy, 0, STEP_IN.down, now.dt)
}
