// A fighter who sets off from a stand pushes off one boot and steps with the other. The motion library lets go of both at once
// and drags them along the floor under the body. Looks only: how fast and how far they go is the game's. README.md.
import { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { Legs, type LegsWant } from '../../game/motion-legs.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { SetOff, pivot, type Feet, type Foot } from './steps.ts'

/** Private in the library (the test fails if any of it is renamed). */
interface Inside extends Feet {
  hold(f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number): void
  aim(i: number, f: Foot, w: LegsWant, x: number, z: number, under: number): void
}

const plugin: FeaturePlugin = {
  id: 'first-step',
  label: 'First step off a planted boot',
  mount() {
    let live = true
    const all = new WeakMap<object, SetOff>()
    const inside = Legs.prototype as unknown as Inside
    /** the body being posed */
    let graph: FullGraph | null = null
    const undo = [
      swap(MotionBody.prototype, 'update', (own) => function (this: MotionBody, dt, input, place) {
        const g = this.graph as FullGraph
        if (!live || !g.legs) return own.call(this, dt, input, place)
        let o = all.get(g.legs)
        if (!o) all.set(g.legs, (o = new SetOff()))
        o.calm = !!input.calm
        graph = g
        try {
          return own.call(this, dt, input, place)
        } finally {
          graph = null
        }
      }),
      swap(Legs.prototype, 'update', (own) => function (this: Legs, pose, dt, place, w) {
        if (live && graph?.legs === this && dt > 0) all.get(this)?.tell(this as unknown as Feet, w, graph.state === 'start', dt)
        own.call(this, pose, dt, place, w)
      }),
      swap(Legs.prototype, 'reset', (own) => function (this: Legs) {
        all.get(this)?.end()
        own.call(this)
      }),
      swap(inside, 'hold', (own) => function (this: Inside, f, i, w, wx, wz, wa, sole, stretched) {
        const o = live ? all.get(this) : undefined
        if (!o?.stays(this, i, stretched)) {
          own.call(this, f, i, w, wx, wz, wa, sole, stretched)
          if (o && !f.held) o.left(f, i)
          return
        }
        f.yaw = pivot(f.yaw, wa)
        const down = w.down[i]
        w.down[i] = 1
        own.call(this, f, i, w, f.x, f.z, f.yaw, 0, 0)
        w.down[i] = down
      }),
      swap(inside, 'aim', (own) => function (this: Inside, i, f, w, x, z, under) {
        const o = live ? all.get(this) : undefined
        if (!o?.swinging(i)) return own.call(this, i, f, w, x, z, under)
        const lift = o.carry(this, i, x, z)
        const had = f.oy.x
        f.oy.x = had + lift
        own.call(this, i, f, w, o.at[0], o.at[1], under)
        f.oy.x = had
        // (or the library would reach down for the floor and take it off again)
        this.clearance[i] = Math.max(0, this.clearance[i] - lift)
      }),
    ]
    return () => {
      live = false
      for (const back of undo.reverse()) back()
    }
  },
}

export default plugin
