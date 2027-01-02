import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { closure, Eyes } from '../astra-face-realism/motion.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

// Eyes times the second sweep from the start of the first, independently
// of the face clock's countdown to its next natural blink.
const REPEAT = 0.25
const SWEEP = 0.14
const PEAK = REPEAT + 0.06
const chains = Object.values(COMBOS)

function throughContact(s: CaptainState): boolean {
  if (s.comboStep === 0 && s.comboDur === DRIVE.swing.dur) return s.comboT <= DRIVE.swing.hitAt
  for (let i = 0; i < chains.length; i++) {
    const hit = chains[i][s.comboStep]
    if (hit && hit.dur === s.comboDur && s.comboT <= hit.hitAt) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'strike-double-blink',
  label: 'Finish paired blinks in strike recovery',
  mount(ctx) {
    let live = true
    // Eyes runs synchronously inside this clock step. Scope the contact
    // window to its owner, even if another face is sampled inside the call.
    let striking: FaceClock | undefined
    const step = FaceClock.prototype.step
    const pose = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      if (!live || !(dt > 0) || state.comboStep < 0 || ctx.phase !== 'play' || !throughContact(state as CaptainState)) {
        return step.call(this, dt, state, cue)
      }
      const previous = striking
      striking = this
      try {
        return step.call(this, dt, state, cue)
      } finally {
        striking = previous
      }
    }

    const delayed = new WeakMap<Eyes, number>()
    const advance = Eyes.prototype.step
    const time = Eyes.prototype.step = function (this: Eyes, clock, dt, quiet) {
      if (!live || quiet || !(dt > 0) || clock.mood !== 'focus' || !this['repeat'] || this['count'] !== clock.blinks) {
        return advance.call(this, clock, dt, quiet)
      }

      const age = this['elapsed']
      // Hold at the fully open boundary. Never rewind a moving lid or
      // replay a sweep lost to a stall. Gaze still gets the full frame.
      if (striking === clock && age <= REPEAT && age + dt > REPEAT && age + dt < REPEAT + SWEEP) {
        this['elapsed'] = REPEAT - dt
        delayed.set(this, clock.blinks)
      }
      advance.call(this, clock, dt, quiet)

      // A slow recovery frame can skip the entire closed interval. As for
      // primary blinks, show that peak once without extending the sweep.
      const now = this['elapsed']
      if (age < PEAK && now >= PEAK && now < REPEAT + SWEEP && delayed.get(this) === clock.blinks
        && closure(age - REPEAT) < 1 && closure(now - REPEAT) < 1) {
        clock.weights.lid = 1
        clock.weights.lower = 0
      }
    }
    return () => {
      live = false
      if (Eyes.prototype.step === time) Eyes.prototype.step = advance
      if (FaceClock.prototype.step === pose) FaceClock.prototype.step = step
    }
  },
}

export default plugin
