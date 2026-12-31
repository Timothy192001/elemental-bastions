import type { CaptainState } from '../../game/captain.ts'
import { FLIGHT_FEEL } from '../../game/flight-feel.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'flight-tumble-expression',
  label: 'Catch a breath when flight runs out',
  mount(ctx) {
    let live = true
    const step = Performance.prototype.step
    const catchBreath = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      const s = state as CaptainState
      // Only an exhausted flight starts the body's tumble clock. Releasing
      // Jump voluntarily and falling from an ordinary jump leave it idle.
      if (!live || !(dt > 0) || !(s.tumble >= 0 && s.tumble < FLIGHT_FEEL.tumble)
        || quiet || ctx.paused || ctx.phase !== 'play' || !s.alive || s.grounded || s.flying
        || s.pounding || s.dodging || s.blocking || s.charging || s.comboStep >= 0 || s.cast
        || casting || (mood !== 'calm' && mood !== 'focus')) return

      // The brows lift first. The lips part as the body tips forward,
      // then settle before the landing brace. Leave gaze and blinks alone.
      const t = s.tumble / FLIGHT_FEEL.tumble
      const lift = ramp(t, 0, 0.14) * (1 - ramp(t, 0.2, 0.64))
      const gasp = ramp(t, 0.06, 0.25) * (1 - ramp(t, 0.3, 0.78))
      const out = this.weights
      out.inner = mix(out.inner, 0.85, lift)
      out.knit = mix(out.knit, -0.18, lift)
      out.smileL *= 1 - lift
      out.smileR *= 1 - lift
      out.press *= 1 - gasp
      out.jaw *= 1 - 0.8 * gasp
      this.open = Math.max(this.open, 0.38 * gasp)
    }
    return () => {
      live = false
      if (Performance.prototype.step === catchBreath) Performance.prototype.step = step
    }
  },
}

export default plugin
