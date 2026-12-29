import type { CaptainState } from '../../game/captain.ts'
import { heavyPose, LANDING } from '../../game/landing.ts'
import { mix, ramp, smooth } from '../../game/motion-math.ts'
import { MOVE } from '../../game/move.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

class Brace {
  falling = false
  landed = false
  age = 0
  strength = 0
  duration = 0
}

const plugin: FeaturePlugin = {
  id: 'landing-expression',
  label: 'Brace the face on hard landings',
  mount(ctx) {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    // Each face has its own clock. The match reuses its pose input.
    const braces = new WeakMap<FaceClock, Brace>()
    const step = FaceClock.prototype.step
    const brace: typeof step = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0)) return w
      const s = state as CaptainState
      let b = braces.get(this)
      const falling = !s.grounded && s.vy < 0
      if (!b) {
        if (!falling && !s.landed) return w
        b = new Brace()
        braces.set(this, b)
      }
      // A render can miss the single touchdown tick, or see it twice.
      // Read the persistent landing kind only on the transition to ground.
      const contact = s.grounded && (b.falling || (s.landed && !b.landed))
      b.falling = falling
      b.landed = s.landed
      if (quiet || ctx.phase !== 'play' || !s.grounded || s.dodging || s.flying
        || (this.mood !== 'calm' && this.mood !== 'focus')) {
        b.strength = 0
        return w
      }
      if (contact) {
        const heavy = s.landKind === 'heavy'
        b.age = 0
        b.duration = heavy ? LANDING.pose.time : MOVE.heavyLandTime
        b.strength = heavy ? 1 : s.landKind === 'hard' ? 0.5 + 0.25 * ramp(s.landImpact, LANDING.hard, 1) : 0
      }
      if (!b.strength) return w
      b.age += dt
      if (b.age >= b.duration) {
        b.strength = 0
        return w
      }

      // Follow the body's compression and release. Keep the gaze and
      // whatever aperture remains in a blink, even at full closure.
      const load = b.strength * smooth(heavyPose(b.age * LANDING.pose.time / b.duration))
      w.lid += (1 - w.lid) * 0.46 * load
      w.lower = mix(w.lower * (1 - 0.46 * load), 0.9 * (1 - w.lid), load)
      w.inner = mix(w.inner, -0.28, load)
      w.knit = mix(w.knit, 1, load)
      w.press = mix(w.press, 1, load)
      w.smileL *= 1 - load
      w.smileR *= 1 - load
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === brace) FaceClock.prototype.step = step
    }
  },
}

export default plugin
