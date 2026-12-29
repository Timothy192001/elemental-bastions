import { breathAt } from '../../game/motion-follow.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

// The face already receives the body's breath clock. Read the same effort
// that deepens the chest movement, without starting a second oscillator.
interface Breathing {
  readonly breathT?: number
  readonly follow?: { readonly effort: number }
}

const plugin: FeaturePlugin = {
  id: 'recovery-breath',
  label: 'Catch breath after exertion',
  mount() {
    let live = true
    const step = Performance.prototype.step
    const recover: typeof step = function (this: Performance, dt, s, mood, w, casting, graph: Breathing | undefined, quiet, fine) {
      const previous = this.open
      step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0) || quiet || !fine || mood !== 'calm' || casting || !s.alive || !s.grounded) return
      const effort = graph?.follow?.effort
      if (!graph || graph.breathT === undefined || effort === undefined || effort <= 0.28) return

      // Walking at 1.60 m/s settles below this threshold. Let the sprint
      // clench release before the lips part, then fade with the body's rest.
      const rest = (1 - ramp(s.speed ?? 0, 1.6, 3.4)) * (1 - ramp(this.weights.jaw, 0, 0.85))
      if (rest <= 0) return
      const out = 0.5 - 0.5 * breathAt(graph.breathT / GRAPH.breath.time)
      const depth = ramp(effort, 0.28, 0.74) * rest
      const target = depth * (0.055 + 0.27 * out)
      // A minimum opening on the exhale, never an offset accumulated on
      // the last frame. Leave stronger expressions and their release alone.
      const opening = target - Math.max(0, target - previous) * Math.exp(-dt / 0.065)
      this.open = Math.max(this.open, opening)
    }
    Performance.prototype.step = recover
    return () => {
      live = false
      if (Performance.prototype.step === recover) Performance.prototype.step = step
    }
  },
}

export default plugin
