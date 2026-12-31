import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import emotes from '../hero-emotes/register.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'town-meditation',
  label: 'Rest the eyes during meditation',
  modes: ['city'],
  mount(ctx) {
    let live = true
    const step = FaceClock.prototype.step
    const rest = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      // Keep the natural blink schedule running underneath the seated pose.
      const w = step.call(this, dt, state, cue)
      if (!live || !(dt > 0) || ctx.mode !== 'city' || this.mood !== 'calm') return w
      const performer = emotes.stage?.performer
      if (!performer || performer.hero.state !== (state as CaptainState)) return w
      const clock = performer.clock
      if (clock.emote?.id !== 'meditate') return w

      // Use the pose on the body, even when another gesture is queued.
      // Time runs backwards on a normal rise. Walking fades the weight instead.
      const close = clock.weight * ramp(clock.t, 0.8, 1.45)
      if (close <= 0) return w
      const open = 1 - close
      w.lid += (1 - w.lid) * close
      w.lower *= open
      w.yaw *= open
      w.pitch *= open
      return w
    }
    return () => {
      live = false
      if (FaceClock.prototype.step === rest) FaceClock.prototype.step = step
    }
  },
}

export default plugin
