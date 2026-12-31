import type { CaptainState } from '../../game/captain.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { breathAt } from '../../game/motion-follow.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

interface Chest {
  readonly state?: string
  readonly breathT?: number
  readonly follow?: { readonly effort: number }
}

const plugin: FeaturePlugin = {
  id: 'sprint-breath',
  label: 'Breathe through sustained sprints',
  mount(ctx) {
    let live = true
    const step = Performance.prototype.step
    const breathe: typeof step = function (this: Performance, dt, state, mood, w, casting, graph: Chest | undefined, quiet, fine) {
      const previous = this.open
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0) || quiet || !fine || casting || graph?.state !== 'loco'
        || graph.breathT === undefined || (mood !== 'calm' && mood !== 'focus')) return
      const s = state as CaptainState
      if (!s.alive || !s.grounded || s.blocking || s.charging || s.cast || s.comboStep >= 0
        || s.stunned || s.staggered || s.downT >= 0 || s.dodging || s.dashT >= 0 || s.flying
        || s.pounding || ctx.paused || (ctx.phase !== 'play' && ctx.mode !== 'city')) return

      // Keep the launch clenched. As work builds, let the jaw yield on
      // the falling chest. The graph already shortens each breath with effort.
      const depth = ramp(s.speed, DRIVE.sprint - 0.5, DRIVE.sprint + 0.5) * ramp(graph.follow?.effort ?? 0, 0.18, 0.55)
      if (!(depth > 0)) return
      const exhale = 0.5 - 0.5 * breathAt(graph.breathT / GRAPH.breath.time)
      const target = depth * (0.05 + 0.25 * exhale)
      // Ease into a minimum opening. The face owns the release and can
      // still carry a stronger expression out of a strike.
      const opening = target - Math.max(0, target - previous) * Math.exp(-dt / 0.065)
      this.open = Math.max(this.open, opening)
      this.weights.press *= 1 - 2.6 * opening
      this.weights.jaw *= 1 - 1.8 * opening
    }
    Performance.prototype.step = breathe
    return () => {
      live = false
      if (Performance.prototype.step === breathe) Performance.prototype.step = step
    }
  },
}

export default plugin
