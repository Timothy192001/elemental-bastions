import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

// The cast name lasts one tick. Keep time to contact on the face's own
// clock so slow motion and hit stops affect the expression and pose alike.
class Effort {
  brace = 0
  until = -1

  step(clock: FaceClock, dt: number, s: BodyState & { castLead?: number }): void {
    if (s.cast) this.until = Math.max(0, s.castLead ?? 0)
    else this.until -= dt

    const holding = s.charging || this.until > 0
    this.brace += ((holding ? 1 : 0) - this.brace) * (1 - Math.exp(-dt / (holding ? 0.09 : 0.035)))
    if (!holding && this.brace < 0.001) this.brace = 0
    if (!this.brace && this.until < -0.26) return

    // Unclench just before contact, then ease back into the original
    // fighting expression. Only use the existing lip, jaw and brow shapes.
    const breath = smooth((0.045 - this.until) / 0.08) * smooth((0.26 + this.until) / 0.225)
    const set = this.brace * (1 - breath)
    const w = clock.weights
    w.press = (w.press + (1 - w.press) * set) * (1 - 0.92 * breath)
    w.jaw = (w.jaw + (1 - w.jaw) * set) * (1 - 0.72 * breath)
    w.stretch += (0.56 - w.stretch) * breath
    w.knit += (1 - w.knit) * set
    w.inner += (0.32 - w.inner) * breath
  }
}

const plugin: FeaturePlugin = {
  id: 'cast-effort',
  label: 'Facial effort on charged casts',
  mount() {
    let live = true
    let quiet = getSettings().reduceMotion
    let faces = new WeakMap<FaceClock, Effort>()
    const off = onSettingsChange(settings => {
      quiet = settings.reduceMotion
      if (quiet) faces = new WeakMap()
    })
    const step = FaceClock.prototype.step
    const pose = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      const weights = step.call(this, dt, state, cue)
      if (!live || quiet || !(dt > 0)) return weights
      let effort = faces.get(this)
      if (this.mood !== 'focus') {
        if (effort) {
          effort.brace = 0
          effort.until = -1
        }
        return weights
      }
      if (!effort) {
        if (!state.cast && !state.charging) return weights
        faces.set(this, effort = new Effort())
      }
      effort.step(this, dt, state)
      return weights
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === pose) FaceClock.prototype.step = step
    }
  },
}

export default plugin
