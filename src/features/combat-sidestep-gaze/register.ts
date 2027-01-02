import type { CaptainState } from '../../game/captain.ts'
import { MOVE } from '../../game/move.ts'
import { FACE, FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'combat-sidestep-gaze',
  label: 'Keep sight of opponents during quick sidesteps',
  mount(ctx) {
    let live = true
    const views = new WeakMap<BodyState, BodyState>()
    const step = FaceClock.prototype.step
    const follow = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const s = state as CaptainState
      if (!live || !s.dodging || !(dt > 0) || !s.grounded || s.dodgeAir || s.dodgeRoll || s.flying
        || s.dodgeDur !== MOVE.stepTime || !(s.foeDist < FACE.foe) || ctx.phase !== 'play' || ctx.paused) {
        return step.call(this, dt, state, cue)
      }

      // A short step retains facing. Let the existing horizontal gaze
      // layers keep tracking the posed head until the step becomes a roll.
      // The shared input and the outer dodge and threat reactions still
      // see the real evasion. Inherit live bearings, never a snapshot.
      let view = views.get(state)
      if (!view) {
        view = Object.create(state, { dodging: { value: false } }) as BodyState
        views.set(state, view)
      }
      return step.call(this, dt, view, cue)
    }
    return () => {
      live = false
      if (FaceClock.prototype.step === follow) FaceClock.prototype.step = step
    }
  },
}

export default plugin
