// A jump while backing off comes down on the boot that reaches back and steps on over it, instead of on both boots, wide apart
// and sliding (README.md). Looks only: nothing on the page, no speed, height or timing is touched.
import { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES, Legs, type LegsWant } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import type { MotionInput, MotionPlace } from '../../game/motion-types.ts'
import { running } from '../fighting-reversals/rules.ts'
import { standOn, type Stride } from '../fighting-reversals/stride.ts'
import type { FeaturePlugin } from '../types.ts'
import { HOP, backs } from './rules.ts'

/** What is read of the motion graph besides the stride; private there (the test fails if any of it is renamed). */
type Lander = Stride & {
  readonly air: boolean
  readonly land: { readonly on: boolean }
}
interface Foot { x: number; z: number; yaw: number; held: boolean; p: number; gx: number; gz: number }
type Hold = (this: Legs, f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number) => void

const joints = makeJoints()

/** One body's landing. */
class Landing {
  up = false
  /** the boot they came down on (0 left, 1 right), or -1, and the seconds since */
  boot = -1
  since = 0

  /** They have just touched down, going backwards: before the first pose on the ground is made. */
  begin(g: Lander, body: MotionBody, i: MotionInput, at: MotionPlace, dt: number): void {
    const { balls, feet } = g.legs
    // where the boots were last seen (the jump is laid over the library's pose, whose own feet are elsewhere)
    const { pos } = placeJoints(joints, g.pose, body.rest, BONE.ballR + 1)
    for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) balls[s * 3 + k] = pos[LEG_BONES[s].ball * 3 + k]
    const v = Math.sqrt(i.vx * i.vx + i.vz * i.vz)
    const ux = i.vx / v
    const uz = i.vz / v
    const boot = balls[0] * ux + balls[2] * uz > balls[3] * ux + balls[5] * uz ? 0 : 1
    // the stride goes on from where that boot is set down
    standOn(g, ux, uz, 0, boot)
    // ... and it is set down where it was seen, a tick ago
    const x = balls[boot * 3] - i.vx * dt
    const z = balls[boot * 3 + 2] - i.vz * dt
    const cs = Math.cos(at.yaw)
    const sn = Math.sin(at.yaw)
    const f = feet[boot] as unknown as Foot
    f.x = at.x + x * cs + z * sn
    f.z = at.z - x * sn + z * cs
    f.held = true
    f.p = -1
    f.gx = f.gz = 0
    this.boot = boot
    this.since = 0
  }
}

const plugin: FeaturePlugin = {
  id: 'hop-back-landing',
  label: 'Landing of a backward jump',
  mount() {
    let live = true
    const landings = new WeakMap<Legs, Landing>()
    const body = MotionBody.prototype
    const legs = Legs.prototype as unknown as { hold: Hold }
    const { update } = body
    const { hold } = legs
    const moved: MotionBody['update'] = function (this: MotionBody, dt, input, place) {
      if (live && dt > 0) {
        const g = this.graph as unknown as Lander
        let l = landings.get(g.legs)
        if (!l) landings.set(g.legs, (l = new Landing()))
        // (a blow, a dodge, a skill, another jump, the stick let go of or turned: the legs are needed for something else)
        if (l.boot >= 0 && ((l.since += dt) > HOP.most || !g.moving || !running(g.state) || !input.grounded || input.move || !backs(input))) l.boot = -1
        if (l.up && !g.air && g.land.on && g.moving && g.behind === 0 && !input.calm && !input.move && backs(input)) l.begin(g, this, input, place, dt)
        l.up = g.air
      }
      update.call(this, dt, input, place)
    }
    // The stride lets go of a boot that is not where it would have it, or not down yet. This one stands until its leg is out.
    const held: Hold = function (this: Legs, f, i, w, wx, wz, wa, sole, stretched) {
      const l = live ? landings.get(this) : undefined
      if (!l || l.boot !== i || (l.since > HOP.least && stretched > HOP.long)) {
        if (l && l.boot === i) l.boot = -1
        return hold.call(this, f, i, w, wx, wz, wa, sole, stretched)
      }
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
