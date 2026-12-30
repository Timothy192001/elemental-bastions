// The back of a coat no longer turns inside out: a hem that is thrown up stops before it goes over, and falls down again. For
// everybody who wears a robe of `RobeMotion`. Looks only. See README.md.
import { ClothSpringChains } from '../../bases/city-expansion/robe-secondary-physics/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { holdBack, type Links } from './rules.ts'

/** The solver's own round of "no link leans further than its cloth allows": this adds the one way it left out. */
interface Solver extends Links {
  limit(): void
}

const plugin: FeaturePlugin = {
  id: 'coat-falls-back',
  label: 'A thrown-up coat falls back',

  mount() {
    const proto = ClothSpringChains.prototype as unknown as Solver
    const { limit } = proto
    // (a solver that has changed under us is left alone)
    if (typeof limit !== 'function') return
    let on = true
    const mine = function (this: Solver): void {
      limit.call(this)
      if (on) holdBack(this)
    }
    proto.limit = mine
    return () => {
      on = false
      // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
      if (proto.limit === mine) proto.limit = limit
    }
  },
}

export default plugin
