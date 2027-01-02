import type { CaptainState } from '../../game/captain.ts'
import { KIT } from '../../game/kit.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { POUND } from '../../game/pound-pose.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'ground-pound-exhale',
  label: 'Exhale on Ground Pound impact',
  mount(ctx) {
    let live = true
    // The animator can reuse one input for different faces.
    const faces = new WeakMap<Performance, { air: number; landed: number; open: number }>()
    const views = new WeakMap<CaptainState, CaptainState>()
    const step = Performance.prototype.step
    const pose = Performance.prototype.step = function (this: Performance, dt, state, mood, w, casting, graph, quiet, fine) {
      if (!live || !(dt > 0)) return step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      const s = state as CaptainState
      const diving = s.pounding && !s.grounded
      let face = faces.get(this)
      // The jaw smooths from its previous opening. Keep our release out
      // of that feedback so a hit or another action takes over immediately.
      if (face?.air) this.open = face.open
      if ((!diving && (!face?.air || !s.grounded || s.landKind !== 'heavy' || s.cast || casting))
        || quiet || ctx.phase !== 'play' || ctx.paused || !s.alive || s.dodging || s.flying
        || s.blocking || s.charging || s.comboStep >= 0 || (mood !== 'focus' && mood !== 'calm')) {
        if (face?.air) face.air = 0
        return step.call(this, dt, state, mood, w, casting, graph, quiet, fine)
      }

      // The press sends a one-frame cast with a fixed lead. Only the
      // jaw needs to ignore it. The actual descent depends on jump height.
      let input = s
      if (s.cast) {
        let view = views.get(s)
        if (!view) {
          view = Object.create(s, { cast: { value: '' } }) as CaptainState
          views.set(s, view)
        }
        input = view
      }
      step.call(this, dt, input, mood, w, false, graph, quiet, fine)

      if (!face) faces.set(this, face = { air: 0, landed: 0, open: 0 })
      face.open = this.open
      let brace = 0, release = 0
      if (diving) {
        face.air += dt
        face.landed = 0
        // Part the lips only in the last part of the dive. Save the peak
        // for contact even when the final airborne sample is very low.
        if (s.vy < 0) release = 0.75 * (1 - ramp(s.height / -s.vy, 0, POUND.drop))
        brace = ramp(face.air, 0, POUND.coil * 0.6) * (1 - release)
      } else {
        // A frame can miss or repeat the single landing cue.
        face.landed += dt
        release = 1 - ramp(face.landed, 0.045, KIT.pound.settle)
        if (!release) {
          face.air = 0
          return
        }
      }

      const out = this.weights
      out.press = mix(out.press, 1, brace) * (1 - release)
      out.jaw = mix(out.jaw, 1, brace) * (1 - 0.85 * release)
      out.stretch = mix(out.stretch * (1 - brace), 0.9, release)
      out.knit = mix(out.knit, 1.25, Math.max(brace, release))
      this.cheek = Math.max(this.cheek, 0.75 * release)
      this.open = Math.max(this.open * (1 - brace), 0.86 * release)
    }
    return () => {
      live = false
      if (Performance.prototype.step === pose) Performance.prototype.step = step
    }
  },
}

export default plugin
