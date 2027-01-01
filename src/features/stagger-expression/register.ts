import { TIME } from '../../combat/hit-reactions/config.ts'
import { tierOf } from '../../combat/hit-reactions/machine.ts'
import type { CaptainState } from '../../game/captain.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'stagger-expression',
  label: 'Regain focus as the feet steady after a hit',
  mount(ctx) {
    let live = true, quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const faces = new WeakMap<FaceClock, { staggers: number; hits: number; age: number }>()
    const views = new WeakMap<BodyState, BodyState>()
    const step = FaceClock.prototype.step
    const steady = FaceClock.prototype.step = function (this: FaceClock, dt, s, cue) {
      const body = s as Partial<CaptainState>
      const count = body.staggers
      if (!live || !(dt > 0) || count === undefined || ctx.paused) return step.call(this, dt, s, cue)

      // The same input serves multiple fighters. Only follow a stagger
      // witnessed by this face, never one inherited on a pooled body.
      const face = faces.get(this)
      if (!face) {
        faces.set(this, { staggers: count, hits: s.hits, age: -1 })
        return step.call(this, dt, s, cue)
      }
      if (count !== face.staggers) {
        face.age = count > face.staggers && s.hits > face.hits && body.hitWeight !== undefined
          && tierOf(body.hitWeight, true, false) === 'medium' ? 0 : -1
        face.staggers = count
      } else if (face.age >= 0 && face.age < TIME.medium) face.age += dt
      face.hits = s.hits

      // End on the actual body flags so rounding cannot cause a final frame of pain.
      if (face.age < 0) return step.call(this, dt, s, cue)
      if (!s.staggered || !s.stunned || !s.alive || s.downT >= 0 || cue?.won || quiet
        || ctx.phase !== 'play') face.age = -1
      if (face.age < TIME.medium || !body.grounded) return step.call(this, dt, s, cue)

      // The body has finished its skid and recovery but cannot act yet.
      // Let the usual blink, gaze and jaw clocks release the wince. Live
      // counters and damage cues still trigger a full flinch on a new hit.
      let view = views.get(s)
      if (!view) {
        view = Object.create(s, { stunned: { value: false }, staggered: { value: false } }) as BodyState
        views.set(s, view)
      }
      return step.call(this, dt, view, cue)
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === steady) FaceClock.prototype.step = step
    }
  },
}

export default plugin
