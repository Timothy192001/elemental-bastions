// A fighter who steps round a foe has a boot on the ground: the motion library let go of both between two steps, and they glided.
// Looks only; nothing on the page. README.md.
import { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { GAIT, LEG_BONES, Legs, type LegsWant } from '../../game/motion-legs.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { Boots, circles, reach, stays } from './rules.ts'

/** Private in the library (the test fails if any of it is renamed). */
interface Foot { x: number; z: number; held: boolean; readonly dx: number; readonly dz: number; readonly oy: { x: number } }
interface Inside {
  readonly feet: readonly Foot[]
  readonly j: { readonly pos: Float32Array }
  readonly rest: { readonly leg: number }
  readonly clearance: { [i: number]: number }
  hold(f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number): void
  aim(i: number, f: Foot, w: LegsWant, x: number, z: number, under: number): void
}

const plugin: FeaturePlugin = {
  id: 'circling-steps',
  label: 'Steps of a fighter who circles',
  mount() {
    const all = new WeakMap<object, Boots>()
    const inside = Legs.prototype as unknown as Inside
    const undo = [
      around(MotionBody.prototype, 'update', (own, on) => function (this: MotionBody, dt, input, place) {
        const { legs } = this.graph as FullGraph
        if (on() && legs) {
          let b = all.get(legs)
          if (!b) all.set(legs, (b = new Boots()))
          b.on = input.grounded && !input.calm && !input.move && circles(input.vx, input.vz)
        }
        own.call(this, dt, input, place)
      }),
      around(Legs.prototype, 'update', (own, on) => function (this: Legs, pose, dt, place, w) {
        const b = on() ? all.get(this) : undefined
        if (!b || !(dt > 0)) return own.call(this, pose, dt, place, w)
        const [f, g] = (this as unknown as Inside).feet
        b.on &&= w.kind === GAIT
        const { down } = w
        const l = down[0]
        const r = down[1]
        if (b.on) {
          down[0] = b.sure(0, l, f.held, g.held)
          down[1] = b.sure(1, r, g.held, f.held)
        }
        b.carry(0, f.held, dt)
        b.carry(1, g.held, dt)
        own.call(this, pose, dt, place, w)
        down[0] = l
        down[1] = r
      }),
      around(inside, 'hold', (own, on) => function (this: Inside, f, i, w, wx, wz, wa, sole, stretched) {
        const b = on() ? all.get(this) : undefined
        if (!b?.on) return own.call(this, f, i, w, wx, wz, wa, sole, stretched)
        const { pos } = this.j
        const hip = LEG_BONES[i].thigh * 3
        const ankle = LEG_BONES[i].foot * 3
        const long = reach(pos[ankle] + f.dx - pos[hip], pos[ankle + 1] - pos[hip + 1], pos[ankle + 2] + f.dz - pos[hip + 2], sole, this.rest.leg)
        if (!stays(this.feet[1 - i].held, long)) return own.call(this, f, i, w, wx, wz, wa, sole, Math.min(stretched, long))
        const down = w.down[i]
        w.down[i] = 1
        own.call(this, f, i, w, f.x, f.z, wa, 0, 0)
        w.down[i] = down
      }),
      around(inside, 'aim', (own, on) => function (this: Inside, i, f, w, x, z, under) {
        const lift = (on() && !f.held && all.get(this)?.lift[i]) || 0
        if (lift === 0) return own.call(this, i, f, w, x, z, under)
        const had = f.oy.x
        f.oy.x = had + lift
        own.call(this, i, f, w, x, z, under)
        f.oy.x = had
        // (or the library would reach down for the floor and take it off again)
        this.clearance[i] = Math.max(0, this.clearance[i] - lift)
      }),
    ]
    return () => {
      for (const back of undo.reverse()) back()
    }
  },
}

export default plugin
