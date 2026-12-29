import { makeCaptainState, type CaptainState } from '../../game/captain.ts'
import { COMBOS, COMBO_LAST } from '../../game/combo.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const chains = Object.values(COMBOS)

// At each step the four chains have distinct durations. Use the timing
// sent to this body, including a bot's opener, never the player's faction.
function contact(step: number, duration: number): number {
  if (step === 0 && duration === DRIVE.swing.dur) return DRIVE.swing.hitAt
  for (let i = 0; i < chains.length; i++) {
    const hit = chains[i][step]
    if (hit && hit.dur === duration) return hit.hitAt
  }
  return 0
}

const plugin: FeaturePlugin = {
  id: 'combo-exhale',
  label: 'Exhale on each melee strike',
  mount() {
    let live = true
    const base = makeCaptainState()
    const step = Performance.prototype.step
    const strike = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      const s = state as CaptainState
      const at = live && dt > 0 && !quiet && mood === 'focus' && s.alive && !s.cast && !s.charging
        && s.comboStep >= 0 && s.comboT >= 0 ? contact(s.comboStep, s.comboDur) : 0
      if (!at) return step.call(this, dt, state, mood, w, casting, graph, quiet, fine)

      // The drive marks the whole chain as casting. Keep the underlying
      // running effort without feeding a continuous cast into the jaw.
      // Only this synchronous face calculation reads the scratch state.
      base.speed = s.speed
      base.grounded = s.grounded
      step.call(this, dt, base, mood, w, false, graph, quiet, fine)

      // Set the lips on the wind-up. A short plateau spans contact even
      // at 24 Hz. The jaw's own release carries through to the next pose.
      const t = s.comboT - at
      const finish = s.comboStep === COMBO_LAST
      const breath = ramp(t, -0.095, -0.012) * (1 - ramp(t, 0.035, finish ? 0.26 : 0.15))
      const brace = ramp(s.comboT, 0, at * 0.65) * (1 - ramp(t, -0.07, 0))
      const force = breath * (finish ? 1 : 0.68)
      const out = this.weights
      out.press = mix(out.press, 1, brace) * (1 - breath)
      out.jaw *= 1 - 0.85 * breath
      out.stretch = mix(out.stretch, 0.9, force)
      out.knit = mix(out.knit, 1.32, Math.max(brace, force))
      out.lid += (1 - out.lid) * 0.15 * force
      out.lower *= 1 - 0.15 * force
      this.cheek = Math.max(this.cheek, 0.78 * force)
      this.open = Math.max(this.open, 0.72 * force)
    }
    return () => {
      live = false
      if (Performance.prototype.step === strike) Performance.prototype.step = step
    }
  },
}

export default plugin
