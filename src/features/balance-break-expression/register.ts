import { BALANCE } from '../../game/balance.ts'
import type { CaptainState } from '../../game/captain.ts'
import { FaceClock, type BodyState } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const breaks = new Set([BALANCE.brokenPlayer, ...Object.values(BALANCE.broken)])

const plugin: FeaturePlugin = {
  id: 'balance-break-expression',
  label: 'Release the wince when Balance recovers',
  mount(ctx) {
    let live = true
    const views = new WeakMap<BodyState, BodyState>()
    const step = FaceClock.prototype.step
    const recover = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      // A break starts the stagger timer at minus its duration. After the
      // stun ends (including a safety roll), the flag lasts another full
      // duration to prevent chained staggers. The fighter can act again.
      if (live && dt > 0 && state.staggered && !state.stunned && state.alive
        && state.downT < 0 && !state.hurt && ctx.phase === 'play'
        && breaks.has((state as CaptainState).staggerLen)) {
        // The animator shares its input across fighters. Only the face
        // ignores this flag. Live hit counters still trigger a new flinch.
        let view = views.get(state)
        if (!view) {
          view = Object.create(state, { staggered: { value: false } }) as BodyState
          views.set(state, view)
        }
        return step.call(this, dt, view, cue)
      }
      return step.call(this, dt, state, cue)
    }
    return () => {
      live = false
      if (FaceClock.prototype.step === recover) FaceClock.prototype.step = step
    }
  },
}

export default plugin
