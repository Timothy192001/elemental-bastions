import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import { DRIVE } from '../../game/motion-drive.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeaturePlugin } from '../types.ts'

const chains = Object.values(COMBOS)

// The face gets the step and its authored duration. The player's element
// would give the wrong contact frame for a nearby opponent.
function throughContact(s: CaptainState): boolean {
  if (s.comboStep === 0 && s.comboDur === DRIVE.swing.dur) return s.comboT <= DRIVE.swing.hitAt
  for (let i = 0; i < chains.length; i++) {
    const hit = chains[i][s.comboStep]
    if (hit && hit.dur === s.comboDur && s.comboT <= hit.hitAt) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'strike-blink-timing',
  label: 'Blink in strike recovery',
  mount(ctx) {
    let live = true
    let quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    const step = FaceClock.prototype.step
    const time = FaceClock.prototype.step = function (this: FaceClock, dt, state, cue) {
      if (live && !quiet && dt > 0 && state.comboStep >= 0 && this['blinkT'] < 0 && this['nextBlink'] <= dt
        && ctx.phase === 'play' && state.alive && !state.stunned && !state.staggered && state.downT < 0
        && !cue?.won && throughContact(state as CaptainState)) {
        // Leave one positive remainder after the clock subtracts dt. The
        // first recovery or cancel frame spends it. A fresh hit still sets
        // the countdown to zero inside step, even on this very frame.
        this['nextBlink'] = dt + Number.EPSILON
      }
      return step.call(this, dt, state, cue)
    }
    return () => {
      live = false
      off()
      if (FaceClock.prototype.step === time) FaceClock.prototype.step = step
    }
  },
}

export default plugin
