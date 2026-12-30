// A fighter who changes direction at a fighting pace, their eyes on the foe, plants a boot, brakes over it and pushes off the
// other way (README.md). Looks only: nothing on the page, no speed, distance or timing is touched.
import { MotionBody } from '../../game/motion-body.ts'
import { Legs, type LegsWant } from '../../game/motion-legs.ts'
import { springTo, wrap } from '../../game/motion-math.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import type { FeaturePlugin } from '../types.ts'
import { REVERSE, brakes, running, turned } from './rules.ts'
import { goOver, standOn, type Stride } from './stride.ts'

interface Foot { x: number; z: number; yaw: number }
type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void

/** One body's reversal. */
export class Reversal {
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
    if (!g.moving || !running(g.state) || i.calm || !i.grounded || g.behind !== 0 || Math.abs(g.spin) > REVERSE.spin) {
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
      if (this.since > REVERSE.most) this.end()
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

const plugin: FeaturePlugin = {
  id: 'fighting-reversals',
  label: 'Planted changes of direction',
  mount() {
    let live = true
    const cuts = new WeakMap<Legs, Reversal>()
    const body = MotionBody.prototype
    const legs = Legs.prototype as unknown as { hold: Hold }
    const { update } = body
    const { hold } = legs
    const { update: step } = Legs.prototype

    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (!live || !(dt > 0)) return update.call(this, dt, input, place)
      const g = this.graph as unknown as Stride
      let cut = cuts.get(g.legs)
      if (!cut) cuts.set(g.legs, (cut = new Reversal()))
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
      if (!cut || cut.boot !== i || stretched - (cut.sink.x * REVERSE.nearer) / cut.leg > REVERSE.long) {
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
        const to = cut.boot >= 0 ? REVERSE.sink : 0
        if (to > 0 || sink.x > 1e-4) {
          springTo(sink, to, to > 0 ? REVERSE.down : REVERSE.up, dt)
          pose.hips[1] -= sink.x / cut.leg
        } else sink.x = sink.v = 0
      }
      step.call(this, pose, dt, place, w)
    }
    body.update = moved
    legs.hold = held
    Legs.prototype.update = stepped
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (body.update === moved) body.update = update
      if (legs.hold === held) legs.hold = hold
      if (Legs.prototype.update === stepped) Legs.prototype.update = step
    }
  },
}

export default plugin
