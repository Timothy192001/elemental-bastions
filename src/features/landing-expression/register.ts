import type { CaptainState } from '../../game/captain.ts'
import { heavyPose, LANDING, landKind, type LandKind } from '../../game/landing.ts'
import { mix, ramp, smooth } from '../../game/motion-math.ts'
import { MOVE } from '../../game/move.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

function strength(kind: LandKind, impact: number): number {
  return kind === 'heavy' ? 1 : kind === 'hard' ? 0.5 + 0.25 * ramp(impact, LANDING.hard, 1) : 0
}

// Begin tightening the face in the last 150 ms. Estimate contact from the
// current descent, never from the landing kind left over from a prior jump.
function anticipate(s: CaptainState): number {
  const down = Math.min(MOVE.maxFall, -s.vy)
  if (!(s.height > 0) || down < MOVE.hangV || s.dashT >= 0) return 0
  const g = MOVE.fallGravity
  const fall = Math.min(MOVE.maxFall, Math.sqrt(down * down + 2 * g * s.height))
  const rolled = fall >= MOVE.rollLandSpeed && s.speed >= MOVE.rollLandMin
  const impact = Math.min(1, fall / MOVE.hardLandSpeed)
  const kind = landKind(impact, fall, s.speed, rolled, s.pounding)
  // Account for time at terminal speed on long drops.
  const time = fall < MOVE.maxFall ? 2 * s.height / (down + fall)
    : (s.height + (fall - down) * (fall - down) / (2 * g)) / fall
  return 0.38 * strength(kind, impact) * (1 - ramp(time, 0, 0.15))
}

class Brace {
  falling = false
  landed = false
  ready = 0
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
      if (quiet || ctx.phase !== 'play' || s.dodging || s.flying
        || (this.mood !== 'calm' && this.mood !== 'focus')) {
        b.ready = b.strength = 0
        return w
      }

      let load: number
      if (!s.grounded) {
        b.strength = 0
        b.ready = falling ? anticipate(s) : 0
        load = b.ready
      } else {
        if (contact) {
          b.age = 0
          b.duration = s.landKind === 'heavy' ? LANDING.pose.time : MOVE.heavyLandTime
          b.strength = strength(s.landKind, s.landImpact)
        }
        if (!b.strength) {
          b.ready = 0
          return w
        }
        b.age += dt
        if (b.age >= b.duration) {
          b.ready = b.strength = 0
          return w
        }
        // Start compression from the last airborne expression. By the
        // midpoint the pose is fully loaded and can release back to rest.
        const phase = b.age / b.duration
        load = mix(phase < 0.5 ? b.ready : 0, b.strength, smooth(heavyPose(phase * LANDING.pose.time)))
      }
      if (!load) return w

      // Keep the gaze and whatever aperture remains in a blink.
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
