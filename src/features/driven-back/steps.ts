// The two boots of a body that is being driven over the ground: one stands where it was set down, the other is on its way to where
// it will carry them next. In place of `Legs.hold` for as long as it lasts; the hips and the solver stay the library's.
import { AIR, GAIT, STAND, type Legs, type LegsWant } from '../../game/motion-legs.ts'
import { wrap, type Spring } from '../../game/motion-math.ts'
import type { RigRest } from '../../game/motion-rig.ts'
import type { MotionPlace } from '../../game/motion-types.ts'
import { DRIVEN, landing, lifted, over, stepHeight, stepTime } from './rules.ts'

/** What is read and set of `Legs` and its feet (private there; the test says so if it changes). */
export interface Foot {
  held: boolean
  p: number
  x: number
  z: number
  yaw: number
  gx: number
  gz: number
  late: boolean
  hurry: number
  readonly oy: Spring
  readonly hang: Spring
}
interface Inside {
  readonly feet: readonly [Foot, Foot]
  readonly rest: RigRest
  readonly fresh: boolean
  readonly px: number
  readonly pz: number
  slope(f: Foot, x: number, z: number, place: MotionPlace): void
}
const inside = (legs: Legs): Inside => legs as unknown as Inside

/** One boot: how far along its step it is (-1: it stands), and where that began. */
class Boot {
  p = -1
  /** how high it is over the floor (m) */
  up = 0
  time = 0.15
  high = 0.05
  sx = 0
  sz = 0
  sa = 0
  sy = 0
}

export class Steps {
  /** the boots are in our hands */
  on = false
  /** seconds in which a blow just taken may still begin it */
  armed = 0
  /** where the stance has its feet (`LegsWant.goal`), as it was told last */
  private readonly goal = new Float32Array(6)
  private told = false
  private readonly boots = [new Boot(), new Boot()]

  /** how high the lower boot is over the floor (m): more than nothing only while neither stands */
  get hover(): number {
    return this.on ? Math.min(this.boots[0].up, this.boots[1].up) : 0
  }

  /** Give the boots back as they are: one in the air is on its way home, one that stands goes on standing. */
  stop(legs: Legs | null): void {
    if (this.on && legs) for (let i = 0; i < 2; i++) if (this.boots[i].p >= 0) inside(legs).feet[i].held = false
    this.on = false
    this.armed = this.boots[0].up = this.boots[1].up = 0
    this.boots[0].p = this.boots[1].p = -1
  }

  /** Before `Legs.update`: which boot goes, and where to. `may`: they are on their feet and do nothing else. */
  plan(legs: Legs, dt: number, place: MotionPlace, w: LegsWant, may: boolean): void {
    const L = inside(legs)
    this.armed = Math.max(0, this.armed - dt)
    const { goal } = this
    if (w.kind !== AIR && w.kind !== GAIT) {
      for (let i = 0; i < 6; i++) goal[i] = w.goal[i]
      this.told = true
    }
    if (!this.on && !(this.armed > 0)) return
    if (!may || !this.told || L.fresh || w.kind === AIR || dt <= 0) {
      if (this.on) this.stop(legs)
      return
    }
    const vx = (place.x - L.px) / dt
    const vz = (place.z - L.pz) / dt
    const speed = Math.sqrt(vx * vx + vz * vz)
    // (put somewhere else, not driven there)
    if (speed * dt > 1.5) return this.stop(legs)
    const { boots } = this
    const cs = Math.cos(place.yaw)
    const sn = Math.sin(place.yaw)
    if (!this.on) {
      if (speed < DRIVEN.from) return
      this.on = true
      for (let i = 0; i < 2; i++) {
        const f = L.feet[i]
        // (one that was in the air already goes on from there)
        if (!f.held) this.lift(i, f, speed)
      }
    }
    // (a pace that picks up for a moment, after a hit-stop, is taken for a walk: it is none)
    if (w.kind === GAIT) {
      w.kind = STAND
      for (let i = 0; i < 6; i++) w.goal[i] = goal[i]
      w.ownX = w.ownZ = 0
    }
    const ux = speed > 1e-3 ? vx / speed : 0
    const uz = speed > 1e-3 ? vz / speed : 0
    // the one further behind its place goes first; from an even stand the one on the side they are driven to
    let next = -1
    let most = -Infinity
    for (let i = 0; i < 2; i++) {
      if (boots[i].p >= 0) continue
      const f = L.feet[i]
      const hx = goal[i * 3] * cs + goal[i * 3 + 1] * sn
      const hz = -goal[i * 3] * sn + goal[i * 3 + 1] * cs
      const behind = (place.x + hx - f.x) * ux + (place.z + hz - f.z) * uz
      const first = behind + 0.2 * (hx * ux + hz * uz)
      const x = f.x - place.x
      const z = f.z - place.z
      const long = -(x * ux + z * uz) > DRIVEN.long * L.rest.leg
      if (long) this.lift(i, f, speed)
      else if (behind > DRIVEN.due && first > most) {
        most = first
        next = i
      }
    }
    if (next >= 0 && boots[1 - next].p < 0) this.lift(next, L.feet[next], speed)
    else if (speed < DRIVEN.till && boots[0].p < 0 && boots[1].p < 0) return this.stop(legs)
    for (let i = 0; i < 2; i++) {
      const b = boots[i]
      const f = L.feet[i]
      // (`Legs.update` asks for `hold` of a foot that stands: both of them, until `aim`)
      f.held = true
      f.p = -1
      f.late = false
      f.hurry = f.gx = f.gz = 0
      if (b.p < 0) continue
      b.p = Math.min(1, b.p + dt / b.time)
      const far = landing(speed, b.time * (1 - b.p), L.rest.leg)
      const tx = place.x + goal[i * 3] * cs + goal[i * 3 + 1] * sn + ux * far
      const tz = place.z - goal[i * 3] * sn + goal[i * 3 + 1] * cs + uz * far
      const u = over(b.p)
      f.x = b.sx + (tx - b.sx) * u
      f.z = b.sz + (tz - b.sz) * u
      f.yaw = b.sa + wrap(place.yaw + goal[i * 3 + 2] - b.sa) * u
      if (b.p > 0.4) L.slope(f, tx, tz, place)
    }
  }

  private lift(i: number, f: Foot, speed: number): void {
    const b = this.boots[i]
    b.p = 0
    b.time = stepTime(speed)
    b.high = stepHeight(speed)
    b.sx = f.x
    b.sz = f.z
    b.sa = f.yaw
    b.sy = f.oy.x
  }

  /** In place of `Legs.hold`: the place is set, here is the height. `sole`: how high the clip itself has it. */
  hold(i: number, f: Foot, dt: number, sole: number): void {
    const b = this.boots[i]
    const was = f.oy.x
    b.up = b.p < 0 ? 0 : Math.max(b.sy * (1 - over(b.p)), b.high * lifted(b.p))
    if (b.p < 0) f.oy.x = 0
    // (from where the clip has it, which may be under the floor, and what `aim` still takes off a boot that stood)
    else f.oy.x = Math.max(b.sy * (1 - over(b.p)), b.high * lifted(b.p) - sole + f.hang.x)
    f.oy.v = dt > 0 ? (f.oy.x - was) / dt : 0
  }

  /** Before `Legs.aim`: a boot in the air bears no weight, so the hips do not come down for it. */
  aim(i: number, f: Foot): void {
    const b = this.boots[i]
    if (b.p < 0) return
    f.held = false
    if (b.p >= 1) {
      b.p = -1
      f.held = true
    }
  }
}
