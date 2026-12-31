import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import { FACE } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'knockout-eyelids',
  label: 'Keep the eyes closed through a knockout',
  mount() {
    let live = true
    const step = Performance.prototype.step
    const settle = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      const previous = this.weights.lid
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0) || mood !== 'out' || s.alive) return

      // A blink or wince can release faster than the resting lids close.
      // Continue from the last visible opening on the existing defeat clock,
      // allowing a blink already in progress to finish closing sooner.
      const out = this.weights
      const lid = 1 - (1 - previous) * Math.exp(-dt / FACE.into.out)
      if (lid > out.lid) {
        // Preserve the lower lid's share of the remaining opening.
        out.lower *= (1 - lid) / (1 - out.lid)
        out.lid = lid
      }
    }
    return () => {
      live = false
      if (Performance.prototype.step === settle) Performance.prototype.step = step
    }
  },
}

export default plugin
