import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { REACT } from '../../game/react.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'blocked-strike-expression',
  label: 'Keep sight of the opponent when a strike is blocked',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const faces = new WeakMap<FaceClock, { recoils: number; age: number }>()
    const views = new WeakMap<BodyState, BodyState>()
    const step = FaceClock.prototype.step
    const recoil = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const count = (state as Partial<CaptainState>).recoils
      if (!live || !(dt > 0) || count === undefined) return step.call(this, dt, state, cue)

      // One input serves several fighters. A newly visible face inherits
      // its own counter without replaying the last blocked strike.
      const face = faces.get(this)
      if (!face) {
        faces.set(this, { recoils: count, age: Infinity })
        return step.call(this, dt, state, cue)
      }
      if (count !== face.recoils) {
        face.age = count > face.recoils ? 0 : Infinity
        face.recoils = count
      } else if (face.age < REACT.recoil.stun) face.age += dt

      // A blocked swing stuns the striker for a short time. Leave later
      // stuns and interruptions entirely to the usual damage expression.
      const end = REACT.recoil.stun
      if (face.age >= end || !state.stunned || quiet || ctx.phase !== 'play' || !state.alive
        || state.hurt || state.staggered || state.downT >= 0 || cue?.won) {
        face.age = Infinity
        return step.call(this, dt, state, cue)
      }

      // Read the live inputs through a face-only view. Never clear stun on
      // the shared body. Fresh hits and damage cues still take precedence.
      let view = views.get(state)
      if (!view) {
        view = Object.create(state, { stunned: { value: false } }) as BodyState
        views.set(state, view)
      }
      const w = step.call(this, dt, view, cue)
      if (this.mood !== 'focus') {
        face.age = Infinity
        return w
      }
      // Peak as the upper body rocks back. Close only a fraction of the
      // remaining aperture so a natural blink still shuts completely.
      const t = face.age / end
      const tension = (0.4 + 0.6 * ramp(t, 0, 0.35)) * (1 - ramp(t, 0.4, 1))
      const close = 0.24 * tension
      w.lid += (1 - w.lid) * close
      w.lower *= 1 - close
      w.inner -= 0.26 * tension
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === recoil) FaceClock.prototype.step = step
    }
  },
}

export default plugin
