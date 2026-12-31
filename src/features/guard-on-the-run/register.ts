// A guard raised in the middle of a run: a boot comes down ahead and they brake over it. The stride's clock used to stop where it
// was, mostly in the air, and they glided on in a split. Looks only; nothing on the page. README.md.
import { MotionBody } from '../../game/motion-body.ts'
import { Legs, type LegsWant } from '../../game/motion-legs.ts'
import { wrap } from '../../game/motion-math.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { standOn, type Stride } from '../fighting-reversals/stride.ts'
import type { FeaturePlugin } from '../types.ts'
import { PLANT, ahead, brakesOn, runsIntoGuard } from './rules.ts'

interface Foot { x: number; z: number; yaw: number; since: number; readonly held: boolean }
type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void

/** One body's guard. */
export class Brake {
  /** the boot that brakes (0 left, 1 right), or -1 */
  boot = -1
  /** the legs still brake */
  on = false
  /** for checks: how many there were */
  count = 0
  private t = 0
  /** how fast they went a tick ago (m/s): the game brakes in the very tick in which the guard comes up */
  private was = 0
  private guard = false

  /** Before the stride of this tick is made; `i` is what the graph will be told, and its stick may be changed. */
  tell(g: Stride, i: MotionInput, leg: number, dt: number): void {
    const fresh = i.guard && !this.guard
    this.guard = i.guard
    const v = Math.sqrt(i.vx * i.vx + i.vz * i.vz)
    const was = Math.max(v, this.was)
    this.was = v
    if (fresh && v > 0.1 && g.moving && g.behind === 0 && runsIntoGuard(i, was, g.state, g.spin)) {
      this.boot = standOn(g, i.vx / v, i.vz / v, ahead(v, leg), -1)
      g.change(i.vx * i.wishX + i.vz * i.wishZ < -0.5 * v ? PLANT.back : PLANT.flow)
      this.on = true
      this.t = 0
      this.count++
    }
    if (!this.on && this.boot < 0) return
    this.t += dt
    const over = !i.guard || !i.grounded || !!i.move
    if (over || this.t > PLANT.long) this.boot = -1
    // (a sprinter runs on over that boot: the stride goes on under them, and the next one brakes)
    this.on = this.on && !over && brakesOn(v, Math.sqrt(i.wishX * i.wishX + i.wishZ * i.wishZ), this.t)
    // (the library waits a while before it sets down a boot that is not where the stride has it)
    if (this.boot >= 0) {
      const f = (g.legs as unknown as { feet: readonly Foot[] }).feet[this.boot]
      if (!f.held) f.since = PLANT.lands
    }
    if (this.on) {
      i.wishX = i.vx / v
      i.wishZ = i.vz / v
    }
  }
}

const plugin: FeaturePlugin = {
  id: 'guard-on-the-run',
  label: 'Brake into a guard',
  mount() {
    let live = true
    const all = new WeakMap<Legs, Brake>()
    const body = MotionBody.prototype
    const legs = Legs.prototype as unknown as { hold: Hold }
    const { update } = body
    const { hold } = legs

    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (!live || !(dt > 0)) return update.call(this, dt, input, place)
      const g = this.graph as unknown as Stride
      let b = all.get(g.legs)
      if (!b) all.set(g.legs, (b = new Brake()))
      const { wishX, wishZ } = input
      b.tell(g, input, this.rest.leg, dt)
      try {
        update.call(this, dt, input, place)
      } finally {
        input.wishX = wishX
        input.wishZ = wishZ
      }
    }
    // The stride lets go of a boot that is not where it would have it. This one stays until its leg is out.
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      const b = live ? all.get(this) : undefined
      if (!b || b.boot !== i || stretched > PLANT.leg) {
        if (b && b.boot === i) b.boot = -1
        return hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
      }
      const off = wrap(wa - f.yaw)
      const by = Math.abs(off) - PLANT.twist
      if (by > 0) f.yaw += (off < 0 ? -by : by) * PLANT.turn
      const down = w.down[i]
      w.down[i] = 1
      hold.call(this, f, i, w, f.x, f.z, f.yaw, 0, 0)
      w.down[i] = down
    }
    body.update = moved
    legs.hold = held
    return () => {
      live = false
      // (whoever wrapped them after us keeps an empty shell)
      if (body.update === moved) body.update = update
      if (legs.hold === held) legs.hold = hold
    }
  },
}

export default plugin
