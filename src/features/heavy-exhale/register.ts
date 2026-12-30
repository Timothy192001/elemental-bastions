import { ORDER } from '../../game/elements.ts'
import { heavyMove } from '../../game/heavy.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { mix, ramp } from '../../game/motion-math.ts'
import { Performance } from '../astra-dynamic-facial-expressions/performance.ts'
import type { BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const kinds = ['neutral', 'rising', 'breaker', 'ender', 'surge'] as const
const strikes = ORDER.flatMap(el => kinds.map(kind => heavyMove(el, kind)))

// Other skills can reuse a clip. Match its startup too.
function heavy(clip: string, lead: number): boolean {
  for (let i = 0; i < strikes.length; i++) {
    if (strikes[i].clip === clip && strikes[i].startup === lead) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'heavy-exhale',
  label: 'Exhale on heavy strike contact',
  mount(ctx) {
    let live = true
    const drives = new WeakMap<object, MotionDrive>()
    const views = new WeakMap<BodyState, BodyState>()
    const update = MotionDrive.prototype.update
    const record = MotionDrive.prototype.update = function (this: MotionDrive, dt, s) {
      update.call(this, dt, s)
      if (live && s.cast) drives.set(this.body.graph, this)
    }

    const step = Performance.prototype.step
    const pose = Performance.prototype.step = function (this: Performance, dt, s, mood, w, casting, graph, quiet, fine) {
      const move = live && dt > 0 && !quiet && casting && graph && mood === 'focus'
        && s.alive && !s.stunned && !s.staggered && !s.charging && s.comboStep < 0
        && ctx.phase === 'play' && !ctx.paused ? drives.get(graph)?.['own'] : null
      if (move?.kind !== 'cast' || !move.plan || !heavy(move.key, move.plan.lead)) {
        return step.call(this, dt, s, mood, w, casting, graph, quiet, fine)
      }

      // Hide the one-frame cast cue from the continuous jaw effort only.
      // Keep the shared body and the earlier gaze and blink layers intact.
      let state = s
      if (s.cast) {
        let view = views.get(s)
        if (!view) {
          view = Object.create(s, { cast: { value: '' } }) as BodyState
          views.set(s, view)
        }
        state = view
      }
      step.call(this, dt, state, mood, w, false, graph, quiet, fine)

      // The drive advances its clock after sampling the displayed pose.
      // Hold the release across contact even at low frame rates.
      const elapsed = move.t - dt
      const t = elapsed - move.plan.lead
      const brace = ramp(elapsed, 0, 0.1) * (1 - ramp(t, -0.1, 0))
      const breath = ramp(t, -0.105, -0.015) * (1 - ramp(t, 0.04, 0.26))
      const out = this.weights
      out.press = mix(out.press, 1, brace) * (1 - breath)
      out.jaw = mix(out.jaw, 1, brace) * (1 - 0.85 * breath)
      out.stretch = mix(out.stretch, 0.95, breath)
      out.knit = mix(out.knit, 1.3, Math.max(brace, breath))
      this.cheek = Math.max(this.cheek, 0.8 * breath)
      this.open = Math.max(this.open * (1 - brace), 0.88 * breath)
    }
    return () => {
      live = false
      if (Performance.prototype.step === pose) Performance.prototype.step = step
      if (MotionDrive.prototype.update === record) MotionDrive.prototype.update = update
    }
  },
}

export default plugin
