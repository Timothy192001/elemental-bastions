import { AWAKEN_FX } from '../../game/awaken.ts'
import type { CaptainState } from '../../game/captain.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'surge-awakening-expression',
  label: 'Catch breath as Awakening begins',
  mount(ctx) {
    let live = true
    // The match reuses its pose input across fighters. Arm each face only
    // after seeing it at rest so coming into view mid-aura never replays it.
    const clocks = new WeakMap<Performance, { age: number }>()
    const step = Performance.prototype.step
    const pose = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0)) return
      const s = state as CaptainState
      if (s.awakened === undefined) return
      const clock = clocks.get(this)
      if (!s.awakened) {
        if (clock) clock.age = 0
        else clocks.set(this, { age: 0 })
        return
      }
      if (!clock || clock.age >= 2 * AWAKEN_FX.aura.flareFade) return
      if (quiet || ctx.phase !== 'play' || !s.alive || (mood !== 'focus' && mood !== 'calm')
        || casting || s.cast || s.charging || s.blocking || s.comboStep >= 0 || s.dodging || s.hurt) {
        clock.age = Infinity
        return
      }

      // Lift the brows and part the lips on the shock. As the initial
      // flare fades, set the jaw and narrow the remaining eye opening.
      clock.age += dt
      const t = clock.age / AWAKEN_FX.aura.flareFade
      const inhale = ramp(t, 0, 0.26) * (1 - ramp(t, 0.34, 0.84))
      const focus = ramp(t, 0.42, 0.94) * (1 - ramp(t, 1.16, 2))
      const out = this.weights
      out.inner = mix(mix(out.inner, 0.48, inhale), -0.28, focus)
      out.knit = mix(mix(out.knit, 0.06, inhale), 1.16, focus)
      out.press = mix(out.press * (1 - inhale), 0.96, focus)
      out.jaw = mix(out.jaw * (1 - 0.82 * inhale), 1, focus)
      this.open = Math.max(this.open, 0.32 * inhale)
      this.cheek = Math.max(this.cheek, 0.34 * focus)
      out.lid += (1 - out.lid) * 0.16 * focus
      out.lower *= 1 - 0.16 * focus
    }
    return () => {
      live = false
      if (Performance.prototype.step === pose) Performance.prototype.step = step
    }
  },
}

export default plugin
