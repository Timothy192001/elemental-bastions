import { downPhase, REACT } from '../../game/react.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// During a back roll the animator hides downT from the motion library.
// Only bridge that gap for a face we just saw lying on the ground.
class Recovery {
  rolling = 0

  rising(s: BodyState, dt: number): boolean {
    const phase = downPhase(s.downT)
    if (phase !== 'up') {
      this.rolling = phase === 'lie' ? REACT.down.rise : 0
      return phase === 'rise'
    }
    if (!s.stunned || s.staggered || !s.alive) this.rolling = 0
    if (this.rolling <= 0) return false
    this.rolling -= dt
    return true
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-combat-refocus',
  label: 'Fighters regain focus as they get up',
  mount() {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const falls = new WeakMap<FaceClock, Recovery>()
    const views = new WeakMap<BodyState, BodyState>()
    const step = FaceClock.prototype.step
    const watch = FaceClock.prototype.step = function (this: FaceClock, dt, s, cue) {
      if (live && dt > 0) {
        let fall = falls.get(this)
        if (!fall && s.downT >= 0) falls.set(this, fall = new Recovery())
        if (fall?.rising(s, dt) && s.alive && !quiet && !s.staggered) {
          // Present only the face with a standing view. The game reuses the
          // same input for many fighters. Inherit the live hit counters and
          // target so a fresh blow, blink or gaze change still wins.
          let view = views.get(s)
          if (!view) {
            view = Object.create(s, { downT: { value: -1 }, stunned: { value: false } }) as BodyState
            views.set(s, view)
          }
          return step.call(this, dt, view, cue)
        }
      }
      return step.call(this, dt, s, cue)
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === watch) FaceClock.prototype.step = step
    }
  },
}

export default plugin
