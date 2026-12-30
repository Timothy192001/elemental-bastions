import type { CaptainState } from '../../game/captain.ts'
import { clamp } from '../../game/motion-math.ts'
import { Eyes } from '../astra-face-realism/motion.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// Match the eye tracker's time constant and the measured iris travel.
const SETTLE = 0.045
const LIMIT = 0.17

class Response {
  rest = 0
  previous = 0
  lead = 0
  quiet = false
}

const plugin: FeaturePlugin = {
  id: 'combat-gaze-response',
  label: 'Quicker eye contact as opponents cross',
  mount(ctx) {
    let live = true
    const eyes = new WeakMap<FaceClock, Response>()

    // Read the face's own glance before combat-eye-tracking adds its turn.
    // Each fighter has a clock, even when the match reuses one body input.
    const pose = Eyes.prototype.step
    const read = Eyes.prototype.step = function (this: Eyes, clock, dt, quiet) {
      pose.call(this, clock, dt, quiet)
      if (!live || !(dt > 0)) return
      const eye = eyes.get(clock)
      if (!eye) return
      eye.rest = clock.weights.yaw
      eye.quiet = quiet
    }

    const step = FaceClock.prototype.step
    const follow = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      if (!live || !(dt > 0)) return step.call(this, dt, state, cue)
      let eye = eyes.get(this)
      if (!eye) {
        eye = new Response()
        eyes.set(this, eye)
      }
      // Only use a glance sampled by Eyes during this very step.
      eye.quiet = true
      const w = step.call(this, dt, state, cue)
      const s = state as CaptainState
      if (eye.quiet || ctx.phase !== 'play' || (this.mood !== 'focus' && this.mood !== 'calm') || s.calm || s.dodging || s.flying) {
        eye.previous = eye.lead = 0
        return w
      }

      // The tracker owns range and fades its turn on target loss. Resetting
      // here at a distance threshold would treat a held gaze as a fresh turn.
      const turn = w.yaw - eye.rest
      if (turn === 0 && eye.previous === 0) {
        eye.lead = 0
        return w
      }

      // If the tracker retains q of its previous offset, retaining q²
      // halves its response time. Apply just the difference, leaving the
      // original target selection, blink and natural eye motion intact.
      const q = Math.exp(-dt / SETTLE)
      eye.lead = q * (turn - eye.previous + q * eye.lead)
      eye.previous = turn
      w.yaw = clamp(w.yaw + eye.lead, -LIMIT, LIMIT)
      return w
    }
    return () => {
      live = false
      if (FaceClock.prototype.step === follow) FaceClock.prototype.step = step
      if (Eyes.prototype.step === read) Eyes.prototype.step = pose
    }
  },
}

export default plugin
