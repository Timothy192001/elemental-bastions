import type { CaptainState } from '../../game/captain.ts'
import { ramp } from '../../game/motion-math.ts'
import { MOVE } from '../../game/move.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FACE, FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// Estimate time to the floor from the current pose. Once at terminal
// speed the remaining distance is covered at a constant rate.
function timeLeft(height: number, fall: number): number {
  const g = MOVE.fallGravity
  const limit = MOVE.maxFall
  const speed = Math.sqrt(fall * fall + 2 * g * height)
  if (speed <= limit) return (speed - fall) / g
  const accelerating = (limit - fall) / g
  return accelerating + (height - (fall + limit) * 0.5 * accelerating) / limit
}

const plugin: FeaturePlugin = {
  id: 'landing-glance',
  label: 'Glance down before landing',
  mount(ctx) {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const step = FaceClock.prototype.step
    const glance = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const w = step.call(this, dt, state, cue)
      const s = state as CaptainState
      if (!live || quiet || !(dt > 0) || s.grounded || !(s.vy < -MOVE.hangV) || !(s.height > 0)
        || s.flying || s.dodging || s.pounding || s.dashT >= 0 || s.tumble >= 0 || s.calm
        || ctx.phase !== 'play' || ctx.paused || s.foeDist < FACE.foe
        || (this.mood !== 'calm' && this.mood !== 'focus')) return w

      // Give a nearby opponent and any recent strike, guard or cast priority.
      // Return to the horizon before the existing touchdown expression.
      const left = timeLeft(s.height, -s.vy)
      const look = ramp(left, 0, 0.09) * ramp(left, 0.24, 0.13)
        * ramp(-s.vy, MOVE.hangV, 5) * ramp(s.foeDist, FACE.foe, FACE.foe + 2)
        * ramp(this['acted'], 0.12, 0.3)
      if (!look) return w

      // Keep the natural small eye movements. Both lids follow the iris
      // using only the aperture left by the blink.
      const down = Math.min(0.11, Math.max(0, w.pitch + 0.13)) * look
      w.pitch -= down
      w.lid += (1 - w.lid) * 1.5 * down
      w.lower *= 1 - 1.5 * down
      return w
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === glance) FaceClock.prototype.step = step
    }
  },
}

export default plugin
