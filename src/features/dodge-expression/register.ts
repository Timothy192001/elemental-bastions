import { mix, ramp } from '../../game/motion-math.ts'
import type { MotionClip, MotionGraph } from '../../game/motion-types.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { FeaturePlugin } from '../types.ts'

type Clock = { breathT?: number; readonly shown?: MotionGraph['shown'] }

// Mirrored clips can lose their role when loaded by name.
function dodge(clip: MotionClip): boolean {
  return clip.role === 'dodge.spin' || clip.clip.name.startsWith('Dodge_Torso_Spin') || clip.clip.name.includes('_S04_Dodge')
}

const plugin: FeaturePlugin = {
  id: 'dodge-expression',
  label: 'Brace and exhale through a dodge',
  mount(ctx) {
    let live = true
    const step = Performance.prototype.step
    const slip: typeof step = function (this: Performance, dt, s, mood, w, casting, graph: Clock | undefined, quiet, fine) {
      const shown = graph?.shown
      const clip = shown?.clip
      if (!live || !(dt > 0) || quiet || !casting || !shown || !clip || !dodge(clip) || ctx.phase !== 'play'
        || !s.alive || mood !== 'focus' || s.comboStep >= 0 || s.cast || s.charging) {
        return step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      }

      // The drive counts the entire evasion as a cast. Keep the normal
      // running effort and let any previous cast fade on its own clock.
      step.call(this, dt, s, mood, w, false, graph, quiet, fine)
      const start = clip.go?.[0] ?? 0
      const end = clip.go?.[1] ?? clip.clip.duration
      if (!(end > start)) return
      const t = (shown.t - start) / (end - start)
      const brace = ramp(t, -0.15, 0.16) * (1 - ramp(t, 0.36, 0.76))
      const breath = ramp(t, 0.37, 0.67) * (1 - ramp(t, 0.74, 1))
      const out = this.weights
      out.press = mix(out.press, 1, brace) * (1 - 0.8 * breath)
      out.jaw *= 1 - 0.55 * breath
      out.stretch = mix(out.stretch, 0.45, breath)
      out.inner = mix(out.inner, -0.32, brace)
      out.lid += (1 - out.lid) * 0.14 * brace
      out.lower *= 1 - 0.14 * brace
      this.cheek = Math.max(this.cheek, 0.53 * brace)
      this.open = Math.max(this.open, 0.31 * breath)
    }
    Performance.prototype.step = slip
    return () => {
      live = false
      if (Performance.prototype.step === slip) Performance.prototype.step = step
    }
  },
}

export default plugin
