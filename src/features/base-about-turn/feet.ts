// The boots of somebody who turns round (pure). The one they stand on stays on its spot and swivels on its ball; the other is
// lifted and carried round. The library lets go of a boot that is twisted under the body, and it was then dragged along the floor.
import { LEGS, LEG_BONES, type Legs, type LegsWant } from '../../game/motion-legs.ts'
import { springTo, type Spring } from '../../game/motion-math.ts'
import type { RigRest } from '../../game/motion-rig.ts'

export const FEET = {
  /** how far the boot they stand on may be turned against the body before it swivels along (rad) */
  twist: 0.3,
  /** how far from its place in the stride it may stand meanwhile (m; the library's own: `LEGS.stretch`) */
  stretch: 0.46,
  /** ... and while the other one is in the air: they would hang there with none (m) */
  alone: 0.75,
  /** ... and how far its leg may reach for it (share of its length) */
  reach: 1.08,
  /** how high the other one is carried (m), all of it once it goes this fast over the ground, nothing below the first (m/s) */
  high: 0.055,
  /** ... and so high when it is about to stand (`LEGS.low` is the most it may be set down from) */
  low: 0.03,
  fast: [0.6, 1.8],
  up: 0.03,
} as const

/** What is read of `Legs` and its feet (private there; the test says so if it changes). */
export interface Foot {
  held: boolean
  /** a step of the library's own: how far along (-1: none) */
  p: number
  x: number
  z: number
  yaw: number
  vx: number
  vz: number
  /** seconds since it was let go of */
  since: number
  readonly oy: Spring
}
interface Stand {
  readonly feet: readonly Foot[]
  readonly rest: RigRest
  readonly j: { readonly pos: Float32Array }
  /** (`walk`: 1 at a walk, 0 at a run) */
  readonly now: { dt: number; walk: number }
}
export type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void
export type Aim = (this: Legs, i: number, f: Foot, w: LegsWant, x: number, z: number, under: number) => void
export type Reach = (this: Legs, slow: boolean) => void

/** Before `Legs.hold`: turns the boot on its ball after the body, whose stride has it at `wa` (rad). */
export function swivel(f: Foot, wa: number): void {
  let off = f.yaw - wa
  off -= 2 * Math.PI * Math.round(off / (2 * Math.PI))
  if (off > FEET.twist) f.yaw += FEET.twist - off
  else if (off < -FEET.twist) f.yaw -= FEET.twist + off
}

/** How much nearer its place in the stride a boot counts as being while they turn, for `Legs.hold` (0..1). */
export const NEARER = LEGS.stretch / FEET.stretch

/** In place of `Legs.hold` while the other boot is in the air: this one stays where it is. False once its leg is too short for that. */
export function stays(legs: Legs, f: Foot, wx: number, wz: number, stretched: number): boolean {
  const x = f.x - wx
  const z = f.z - wz
  if (!(stretched < FEET.reach && x * x + z * z < FEET.alone * FEET.alone)) return false
  springTo(f.oy, 0, 0.1, (legs as unknown as Stand).now.dt)
  return true
}

/** Before `Legs.aim`: a boot on its way round goes over the floor, not along it. */
export function carry(legs: Legs, f: Foot, i: number, w: LegsWant): void {
  if (f.held || f.p >= 0) return
  const { j, rest, now } = legs as unknown as Stand
  // as soon as the library may set it down it does, though it is not where the stride has it: till then only just off the floor
  const lands = w.down[i] > LEGS.on + LEGS.late * now.walk
  if (lands) f.since = LEGS.back + 0.1
  const v = Math.sqrt(f.vx * f.vx + f.vz * f.vz)
  const u = Math.max(0, Math.min(1, (v - FEET.fast[0]) / (FEET.fast[1] - FEET.fast[0])))
  const lack = ((lands ? FEET.low : FEET.high) + rest.ball - j.pos[LEG_BONES[i].ball * 3 + 1]) * u
  if (lack > f.oy.x) springTo(f.oy, lack, FEET.up, now.dt)
}
