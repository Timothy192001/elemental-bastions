// Soldiers inside the walls of a base siege walk instead of lurching 16 times a second. Nothing on the page, nothing to
// press, and the siege's own rules are only read. README.md.
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { FeaturePlugin } from '../types.ts'
import { Ranks, type Inside } from './ranks.ts'

const plugin: FeaturePlugin = {
  id: 'siege-steady-ranks',
  label: 'Steady ranks inside the walls',

  mount() {
    const ranks = new Ranks()
    const siege = SiegeMatch.prototype as unknown as Inside
    const was = siege.place
    const mine = (siege.place = function (this: Inside, dt) {
      ranks.before(this)
      was.call(this, dt)
      ranks.after(this, dt)
    })
    return () => {
      if (siege.place === mine) siege.place = was
    }
  },
}

export default plugin
