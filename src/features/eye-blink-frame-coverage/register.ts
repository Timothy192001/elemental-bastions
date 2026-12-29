import { closure, Eyes } from '../astra-face-realism/motion.ts'
import type { FeaturePlugin } from '../types.ts'

// The lids meet from 45 to 79 ms. At 24 Hz the samples on either side
// are 42 and 83 ms. A dropped frame can miss much more of the blink.
const PEAK = 0.06

const plugin: FeaturePlugin = {
  id: 'eye-blink-frame-coverage',
  label: 'Complete blinks on slow frames',
  mount() {
    const samples = new WeakMap<Eyes, { count: number; age: number }>()
    let live = true
    const step = Eyes.prototype.step
    const sample = Eyes.prototype.step = function (this: Eyes, clock, dt, quiet) {
      step.call(this, clock, dt, quiet)
      if (!live || !(dt > 0) || !clock.blinks) return
      let blink = samples.get(this)
      if (!blink) {
        blink = { count: clock.blinks, age: 0 }
        samples.set(this, blink)
        return
      }
      // Follow the seeded start, including a startle. Leave any secondary
      // blink to the original curve and never restart one after a pause.
      if (blink.count !== clock.blinks) {
        blink.count = clock.blinks
        blink.age = 0
        return
      }
      const before = blink.age
      if (before >= PEAK) return
      blink.age += dt
      if (blink.age < PEAK || quiet || clock.mood === 'out') return

      // If either sample already closed the eye, keep the original timing.
      // A whole blink lost to a long stall has already finished.
      const now = closure(blink.age)
      if (now > 0 && now < 1 && closure(before) < 1) {
        clock.weights.lid = 1
        clock.weights.lower = 0
      }
    }
    return () => {
      live = false
      if (Eyes.prototype.step === sample) Eyes.prototype.step = step
    }
  },
}

export default plugin
