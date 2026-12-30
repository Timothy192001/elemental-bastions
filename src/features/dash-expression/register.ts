import type { CaptainState } from '../../game/captain.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { MOVE } from '../../game/move.ts'
import { DASH_FX } from '../../game/punch-fx.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'dash-expression',
  label: 'Brace and exhale on the dash push',
  mount(ctx) {
    let live = true
    const step = Performance.prototype.step
    const dash = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      if (!live || !(dt > 0) || quiet || casting) return
      const s = state as CaptainState
      const t = s.dashT
      // Element Charge shares this clock, including a second stride.
      // Only its initial push should draw a breath.
      if (!(t >= 0 && t < MOVE.dashTime) || ctx.phase !== 'play' || ctx.paused
        || (mood !== 'calm' && mood !== 'focus') || !s.alive || s.stunned || s.staggered || s.downT >= 0
        || s.dodging || s.blocking || s.comboStep >= 0 || s.cast || s.charging || s.flying || s.pounding) return

      // Set the lips during acceleration, then release as the burst trails off.
      const push = DASH_FX.burst
      const brace = ramp(t, 0, push * 0.3) * (1 - ramp(t, push * 0.5, push))
      const breath = ramp(t, push * 0.5, push) * (1 - ramp(t, push, MOVE.dashTime))
      const force = breath * (s.dashBack ? MOVE.dashBackDistance / MOVE.dashDistance : 1)
      const out = this.weights
      out.press = mix(out.press, 1, brace) * (1 - 0.85 * force)
      out.jaw = mix(out.jaw, 1, brace) * (1 - 0.65 * force)
      out.stretch = mix(out.stretch, 0.52, force)
      out.inner = mix(out.inner, -0.32, brace)
      // Backward thrust comes from in front of the fighter. Narrow the
      // remaining aperture against it without disturbing a full blink.
      const close = (s.dashBack ? 0.24 : 0.14) * brace
      out.lid += (1 - out.lid) * close
      out.lower *= 1 - close
      this.cheek = Math.max(this.cheek, 0.56 * brace)
      this.open = Math.max(this.open, 0.36 * force)
    }
    return () => {
      live = false
      if (Performance.prototype.step === dash) Performance.prototype.step = step
    }
  },
}

export default plugin
