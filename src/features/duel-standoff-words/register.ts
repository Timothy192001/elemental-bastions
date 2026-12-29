// A duel's standoff can be read. "Hajime!" and "Hold Punch, let go when..." came in the same moment and in the same place, so
// for a second nobody could read what costs a fifth of the health if it is done wrong. Now one speaks at a time, on a plate,
// and Punch is lit while it is the button to hold. Words and looks only: the standoff's rules are the game's. README.md.
import { Input } from '../../game/input.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { StandoffLine } from './line.ts'

let line: StandoffLine | null = null

const plugin: FeaturePlugin = {
  id: 'duel-standoff-words',
  label: 'Readable standoff at the start of a duel',
  // (Combat Depth has the Challenge, which is the same standoff)
  modes: ['duel', 'trial', 'depth'],

  mount(ctx) {
    const mine = (line = new StandoffLine(ctx.hud, () => getSettings().reduceMotion))
    const { sample } = Input.prototype
    // (whether Punch is down, whatever it is pressed with)
    const asked = function (this: Input): void {
      sample.call(this)
      mine.held(this.attack)
    }
    Input.prototype.sample = asked
    return () => {
      if (Input.prototype.sample === asked) Input.prototype.sample = sample
      mine.dispose()
      if (line === mine) line = null
    }
  },

  update() {
    line?.find()
  },
}

export default plugin
