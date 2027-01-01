// The hero's sash has weight: it hangs at a walk, trails low on a sidestep, streams at a sprint, swings on when they stop and
// flies up as they fall. It stood out level from the hip like a board at any pace before (README.md).
import { LENGTH, LINKS, Sash } from '../astra-ref-ribbon-speed/physics.ts'
import { Tails } from '../hero-waist-sash/tails.ts'
import type { FeaturePlugin } from '../types.ts'
import { Lie, type Laid } from './lie.ts'
import { Rope } from './rope.ts'

/** The shape's own steps (`tails.ts`), which only it calls. */
interface Cloth extends Laid {
  step: Tails['step']
  reset: Tails['reset']
  cloth(t: number): void
}

const plugin: FeaturePlugin = {
  id: 'sash-weight',
  label: 'Weight in the waist sash',
  mount() {
    const proto = Sash.prototype
    const { step, reset } = proto
    const ropes = new WeakMap<Sash, Rope>()
    let live = true
    // The cloth itself (`hero-waist-sash`) is laid along `points` and pushed off the legs there, as before.
    const weighed: Sash['step'] = function (this: Sash, dt, vx, vz) {
      if (!live) return step.call(this, dt, vx, vz)
      let rope = ropes.get(this)
      if (!rope) ropes.set(this, (rope = new Rope(LINKS + 1, LENGTH)))
      const a = this.anchor
      rope.step(dt, a.x, a.y, a.z, this.points)
    }
    const anew: Sash['reset'] = function (this: Sash) {
      reset.call(this)
      ropes.get(this)?.reset()
    }
    proto.step = weighed
    proto.reset = anew

    const shape = Tails.prototype as unknown as Cloth
    const { step: lay, reset: loose, cloth } = shape
    const lies = new WeakMap<object, Lie>()
    let seconds = 0
    const laid: Cloth['step'] = function (this: Tails, dt, chain) {
      seconds = dt
      lay.call(this, dt, chain)
    }
    const flat = function (this: Cloth, t: number): void {
      if (!live) return cloth.call(this, t)
      let lie = lies.get(this)
      if (!lie) lies.set(this, (lie = new Lie()))
      lie.turn(t, seconds, this)
      cloth.call(this, t)
      lie.back(this)
    }
    const free: Cloth['reset'] = function (this: Tails) {
      loose.call(this)
      lies.get(this)?.reset()
    }
    shape.step = laid
    shape.cloth = flat
    shape.reset = free
    return () => {
      live = false
      if (shape.step === laid) shape.step = lay
      if (shape.cloth === flat) shape.cloth = cloth
      if (shape.reset === free) shape.reset = loose
      if (proto.step === weighed) proto.step = step
      if (proto.reset === anew) proto.reset = reset
    }
  },
}

export default plugin
