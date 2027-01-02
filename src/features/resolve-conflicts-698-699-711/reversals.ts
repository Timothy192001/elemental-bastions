// PR #699 (fighting-reversals: backing off, then going in, is a planted cut instead of a skate), carried in this folder because
// `src/features/fighting-reversals/` may not be edited here. It is that plugin as the PR has it: the same plant, brake and push
// off, plus hips that sink over the boot (a wrap of `Legs.update`) and a reach that reckons with them, and a boot held a little
// longer (`CUT.most`). README.md ("Planted cuts").
//
// While this runs, main's `fighting-reversals` stands aside: its every tick ends at once when a body spins faster than
// `REVERSE.spin`, and that is set below zero here (and put back on the way out), so its wraps only pass on to the ones they
// wrapped. This copy reads its own `SPIN`. Each rule and number but those in `CUT` is main's own (`rules.ts`, `stride.ts`).
import { MotionBody } from '../../game/motion-body.ts'
import { Legs, type LegsWant } from '../../game/motion-legs.ts'
import { springTo, wrap } from '../../game/motion-math.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { REVERSE, brakes, running, turned } from '../fighting-reversals/rules.ts'
import { goOver, standOn, type Stride } from '../fighting-reversals/stride.ts'

/** What PR #699 changed or added to `REVERSE`. */
export const CUT = {
  /** the boot is let go of so many seconds after they went the other way (was 0.2) */
  most: 0.26,
  /** the hips sink so far over the boot (m), and take about so long to go down and to come up again (s) */
  sink: 0.1,
  down: 0.12,
  up: 0.24,
  /** a metre of that makes the leg so much shorter (its height over its length, for a boot well behind) */
  nearer: 0.85,
} as const

/** main's `REVERSE.spin`, read before anything is mounted */
export const SPIN: number = REVERSE.spin
/** main's table, for the one number this puts aside */
const theirs = REVERSE as unknown as { spin: number }
/** spun faster than this is every body: main's plugin has nothing to do */
export const ASIDE = -1
/** how many of this are mounted (a test may mount one more over the game's) */
let aside = 0

interface Foot { x: number; z: number; yaw: number }
type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void

/** One body's reversal. */
export class Cut {
  /** the stick is against the way they go, and a boot is meant to brake */
  braking = false
  /** the boot that brakes and pushes off (0 left, 1 right), or -1 */
  boot = -1
  /** seconds since they went the other way (-1: they have not) */
  since = -1
  /** how far the hips are let down over the boot (m), and how fast that changes */
  readonly sink = { x: 0, v: 0 }
  /** the length of their legs (m) */
  leg = 1
  /** for checks: how many there were */
  count = 0

  end(): void {
    this.braking = false
    this.boot = this.since = -1
  }

  /** Before the stride of this tick is made: `i` is what the graph will be told. */
  tell(g: Stride, i: MotionInput, leg: number, dt: number): void {
    this.leg = leg
    if (!g.moving || !running(g.state) || i.calm || !i.grounded || g.behind !== 0 || Math.abs(g.spin) > SPIN) {
      if (this.braking || this.boot >= 0) this.end()
      return
    }
    if (turned(i, g.sx.x, g.sz.x)) {
      this.boot = goOver(g, i.vx, i.vz)
      g.change(REVERSE.push)
      this.braking = false
      this.since = 0
      this.count++
      return
    }
    if (this.since >= 0) {
      this.since += dt
      if (this.since > CUT.most) this.end()
    }
    if (this.braking) {
      // (they thought better of it)
      if (i.vx * i.wishX + i.vz * i.wishZ >= 0) this.end()
    } else if (brakes(i)) {
      const v = Math.sqrt(i.vx * i.vx + i.vz * i.vz)
      this.boot = standOn(g, i.vx / v, i.vz / v, (v * v) / (2 * REVERSE.brake) + REVERSE.room * leg, -1)
      g.change(REVERSE.plant)
      this.braking = true
      this.since = -1
    }
  }
}

/** Wraps `MotionBody.update`, `Legs.hold` and `Legs.update`, and puts main's plugin aside; gives back what undoes all four. */
export const reversals = {
  mount(): () => void {
    let live = true
    const cuts = new WeakMap<Legs, Cut>()
    const body = MotionBody.prototype
    const legs = Legs.prototype as unknown as { hold: Hold }
    const { update } = body
    const { hold } = legs
    const { update: step } = Legs.prototype
    if (aside++ === 0) theirs.spin = ASIDE

    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (!live || !(dt > 0)) return update.call(this, dt, input, place)
      const g = this.graph as unknown as Stride
      let cut = cuts.get(g.legs)
      if (!cut) cuts.set(g.legs, (cut = new Cut()))
      const { vx, vz, wishX, wishZ } = input
      if (cut.braking && vx * vx + vz * vz < REVERSE.over * REVERSE.over) {
        const w = Math.sqrt(wishX * wishX + wishZ * wishZ)
        if (w > 0.3) {
          input.vx = (wishX / w) * REVERSE.over
          input.vz = (wishZ / w) * REVERSE.over
        }
      }
      cut.tell(g, input, this.rest.leg, dt)
      try {
        update.call(this, dt, input, place)
      } finally {
        input.vx = vx
        input.vz = vz
      }
    }
    // The stride lets go of a boot that is not where it would have it, or that the hips have turned away from. This one
    // stays where it is until its leg is out.
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      const cut = live ? cuts.get(this) : undefined
      // (the library reckons with hips where the gait has them; let down, they are so much nearer to the boot)
      if (!cut || cut.boot !== i || stretched - (cut.sink.x * CUT.nearer) / cut.leg > REVERSE.long) {
        if (cut && cut.boot === i) cut.boot = -1
        return hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
      }
      const off = wrap(wa - f.yaw)
      const by = Math.abs(off) - REVERSE.twist
      if (by > 0) f.yaw += (off < 0 ? -by : by) * REVERSE.turn
      const down = w.down[i]
      w.down[i] = 1
      hold.call(this, f, i, w, f.x, f.z, f.yaw, 0, 0)
      w.down[i] = down
    }
    // They sink into it, or the leg they push off with is too short within three frames, and the boot is let go of.
    const stepped: Legs['update'] = function (this: Legs, pose, dt, place, w) {
      const cut = live ? cuts.get(this) : undefined
      if (cut) {
        const { sink } = cut
        const to = cut.boot >= 0 ? CUT.sink : 0
        if (to > 0 || sink.x > 1e-4) {
          springTo(sink, to, to > 0 ? CUT.down : CUT.up, dt)
          pose.hips[1] -= sink.x / cut.leg
        } else sink.x = sink.v = 0
      }
      step.call(this, pose, dt, place, w)
    }
    body.update = moved
    legs.hold = held
    Legs.prototype.update = stepped
    return () => {
      if (live && --aside === 0 && theirs.spin === ASIDE) theirs.spin = SPIN
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (body.update === moved) body.update = update
      if (legs.hold === held) legs.hold = hold
      if (Legs.prototype.update === stepped) Legs.prototype.update = step
    }
  },
}
