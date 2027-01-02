import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// Match the width of a glance first chosen in focus by FaceClock.stepEyes.
const FOCUS = 0.35

const plugin: FeaturePlugin = {
  id: 'combat-glance-transition',
  label: 'Narrow idle glances as a fight begins',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const idle = new WeakMap<FaceClock, boolean>()
    const step = FaceClock.prototype['stepEyes']
    const focus: typeof step = function (this: FaceClock, dt, mood) {
      if (live) {
        // The clock draws a new target only when the current look expires.
        // Remember which scale it used, even across a flinch or a brief
        // loss of focus. Never shrink the same glance twice.
        if (this['look'] <= dt) idle.set(this, mood === 'calm')
        else if (mood === 'focus' && idle.get(this) && !quiet && ctx.phase === 'play' && !ctx.paused) {
          const aim = this['aim']
          aim[0] *= FOCUS
          aim[1] *= FOCUS
          idle.set(this, false)
        }
      }
      // The usual easing, tiny eye movements and subsequent head tracking
      // all run on the same clock, with no extra random draw.
      step.call(this, dt, mood)
    }
    FaceClock.prototype['stepEyes'] = focus
    return () => {
      live = false
      off()
      if (FaceClock.prototype['stepEyes'] === focus) FaceClock.prototype['stepEyes'] = step
    }
  },
}

export default plugin
