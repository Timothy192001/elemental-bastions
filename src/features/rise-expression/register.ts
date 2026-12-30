import { REACTION } from '../../combat/hit-reactions/config.ts'
import { ramp } from '../../game/motion-math.ts'
import type { MotionGraph } from '../../game/motion-types.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

type Clock = { breathT?: number; readonly shown?: MotionGraph['shown'] }
const roll = REACTION.roll

const plugin: FeaturePlugin = {
  id: 'rise-expression',
  label: 'Exhale as the feet land after a shoulder roll',
  mount(ctx) {
    let live = true
    const step = Performance.prototype.step
    const recover: typeof step = function (this: Performance, dt, s, mood, w, casting, graph: Clock | undefined, quiet, fine) {
      const shown = graph?.shown
      if (!live || !(dt > 0) || quiet || !casting || !s.stunned || mood !== 'focus'
        || !s.alive || s.staggered || s.cast || s.charging || s.comboStep >= 0
        || shown?.clip?.role !== roll.clip || ctx.phase !== 'play' || ctx.paused) {
        return step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      }

      // The roll plays as a timed move, so the drive reports a cast for
      // the whole get-up. Let the impact fade without starting attack effort.
      step.call(this, dt, s, mood, w, false, graph, quiet, fine)

      // Follow the recorded foot plant even in slow motion. Leave a
      // stronger response to a blow alone and settle before standing.
      const breath = ramp(shown.t, roll.from, roll.feet) * (1 - ramp(shown.t, roll.feet, roll.to))
      this.open = Math.max(this.open, 0.28 * breath)
      this.weights.press *= 1 - 0.8 * breath
      this.weights.jaw *= 1 - 0.55 * breath
    }
    Performance.prototype.step = recover
    return () => {
      live = false
      if (Performance.prototype.step === recover) Performance.prototype.step = step
    }
  },
}

export default plugin
