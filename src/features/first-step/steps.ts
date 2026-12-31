// Setting off from a stand (pure): one boot pushes while the other steps, and then they change over. The stride, its clock and
// how fast anybody goes are the game's; this only says when a boot may leave its spot, and how it is carried from there.
import { GAIT, LEG_BONES, STAND, type Legs, type LegsKind, type LegsWant } from '../../game/motion-legs.ts'
import { smooth, wrap, type Spring } from '../../game/motion-math.ts'

export const STEP = {
  /** the boot that pushes is let go of when its leg would have to be this long (share), or after so many seconds */
  leg: 0.99,
  most: 0.25,
  /** seconds a boot takes from its spot onto the stride's own path, how high it goes in between (m), the share of the way after
   *  which it is low again, and the one before which it is not set down */
  time: 0.175,
  high: 0.08,
  low: 0.92,
  land: 0.85,
  /** a boot that pushes turns on its ball when the hips have come this much further round (radians), by this share of the rest
   *  a tick */
  twist: 0.6,
  turn: 0.3,
} as const

/** What is read and set of a foot of the motion library's; private there (the test fails if any of it is renamed). */
export interface Foot {
  held: boolean
  late: boolean
  yaw: number
  x: number
  z: number
  vx: number
  vz: number
  dx: number
  dz: number
  readonly p: number
  readonly ox: Spring
  readonly oz: Spring
  readonly oy: Spring
}
export type Feet = Pick<Legs, 'balls'> & {
  readonly feet: readonly Foot[]
  readonly clearance: Float32Array
  readonly now: { readonly h: number; readonly cs: number; readonly sn: number }
  readonly j: { readonly pos: Float32Array }
  readonly rest: { readonly ball: number }
}

/** A boot on its way from its spot onto the stride's path. */
class Swing {
  /** seconds it has been on it (-1: it is not) */
  t = -1
  /** it goes over from its spot onto the path bit by bit; the boot that pushed is brought back by the library, for it has the
   *  body to catch up with */
  ease = false
  /** where it began (world) */
  x = 0
  z = 0
  /** how much higher than the stride has it (m) */
  lift = 0
}

/** One fighter's feet as they set off. */
export class SetOff {
  /** the hero of the walkable base, who strolls: left alone */
  calm = false
  /** the boot that pushes (0 left, 1 right), or -1 */
  boot = -1
  /** for checks: how many there were */
  count = 0
  /** where a boot is shown (figure space), after `carry` */
  readonly at = new Float64Array(2)
  private readonly swings = [new Swing(), new Swing()]
  private kind: LegsKind = STAND
  /** seconds since they set off, and how many boots have left their spot since */
  private t = 0
  private gone = 2
  /** they set off with a clip of its own, whose stepping leg is as it should be */
  private clip = false

  end(): void {
    this.boot = -1
    this.gone = 2
    for (let i = 0; i < 2; i++) this.swings[i].t = -1
  }

  /** Before the legs of this tick are made. `clip`: they set off with a clip of its own, which has both feet down at first. */
  tell({ feet, balls }: Feet, w: LegsWant, clip: boolean, dt: number): void {
    const { swings, kind } = this
    this.kind = w.kind
    if (kind !== w.kind) {
      // (from here on it is measured from another place: the library takes a boot that is in the air over as it is)
      for (let i = 0; i < 2; i++) {
        if (swings[i].t < 0) continue
        this.drop(feet[i], swings[i])
        // (home at the slower of its two paces: it may have further to go than the library reckons with)
        if (w.kind === STAND) feet[i].late = true
      }
      if (w.kind === GAIT && kind === STAND && !this.calm && feet[0].held && feet[1].held) {
        // whichever the stride lifts first steps, and the other one pushes; in a clip, the one behind
        this.boot = !clip ? -1 : (balls[0] - balls[3]) * w.tx + (balls[2] - balls[5]) * w.tz < 0 ? 0 : 1
        this.clip = clip
        this.t = this.gone = 0
        this.count++
      } else if (w.kind !== STAND) this.end()
    }
    this.t += dt
    for (let i = 0; i < 2; i++) {
      const s = swings[i]
      if (s.t < 0) continue
      s.t += dt
      if (s.ease && s.t < STEP.land * STEP.time) w.down[i] = 0
    }
  }

  /** Is boot `i` to stay where it is? Not once the other one is down. */
  stays({ feet }: Feet, i: number, stretched: number): boolean {
    if (this.boot !== i) return false
    if ((this.gone > 0 && feet[1 - i].held) || stretched > STEP.leg || this.t > STEP.most) this.boot = -1
    return this.boot === i
  }

  /** The library has just let go of boot `i`. */
  left(f: Foot, i: number): void {
    if (this.kind !== GAIT || this.gone > 1 || f.p >= 0) return
    const s = this.swings[i]
    const first = this.gone++ === 0
    this.boot = first ? 1 - i : -1
    if (first && this.clip) return
    s.t = s.lift = 0
    s.ease = first
    if (!s.ease) return
    s.x = f.x
    s.z = f.z
    f.ox.x = f.oz.x = f.ox.v = f.oz.v = 0
  }

  /** Is boot `i` on its way? */
  swinging(i: number): boolean {
    return this.swings[i].t >= 0
  }

  /** The stride has boot `i` at `x`, `z` (figure space): where it is shown instead goes into `at`. Returns how much higher (m). */
  carry(legs: Feet, i: number, x: number, z: number): number {
    const { at } = this
    const s = this.swings[i]
    const f = legs.feet[i]
    const u = s.t / STEP.time
    at[0] = x
    at[1] = z
    if (f.held || u >= 1) {
      this.drop(f, s)
      return 0
    }
    if (s.ease) this.behind(legs, f, s, smooth(u) - 1)
    // (only what it lacks of a clear step is added, eased in where the two meet)
    const v = Math.min(1, u / STEP.low)
    const up = 4 * v * (1 - v)
    const lack = STEP.high * up - (legs.j.pos[LEG_BONES[i].ball * 3 + 1] - legs.rest.ball + f.oy.x)
    s.lift = 0.5 * (lack + Math.sqrt(lack * lack + 1e-4)) * Math.min(1, up * 3)
    return s.lift
  }

  /** It is still that share of the way short of the stride's own path. */
  private behind(legs: Feet, f: Foot, s: Swing, share: number): void {
    const { at } = this
    const { h, cs, sn } = legs.now
    const x = (f.x - s.x) * share
    const z = (f.z - s.z) * share
    f.x += x
    f.z += z
    f.vx += x / h
    f.vz += z / h
    const left = x * cs - z * sn
    const ahead = x * sn + z * cs
    f.dx += left
    f.dz += ahead
    at[0] += left
    at[1] += ahead
  }

  /** The library has the boot again; what it was lifted by goes by itself. */
  private drop(f: Foot, s: Swing): void {
    s.t = -1
    f.oy.x += s.lift
    s.lift = 0
  }
}

/** Which way a boot points that stays, now that the hips want it to point `wanted` (radians). */
export function pivot(yaw: number, wanted: number): number {
  const off = wrap(wanted - yaw)
  const by = Math.abs(off) - STEP.twist
  return by > 0 ? yaw + (off < 0 ? -by : by) * STEP.turn : yaw
}
