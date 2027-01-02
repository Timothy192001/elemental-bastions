// Siege overhaul, the gap closed: the attackers' rams no longer roll alone through the garrison outside the wall. In the
// player's attack the squads before the wall go for a ram that comes near (one across its road, the others at its sides),
// and in either siege a ram cannot roll through soldiers who stand in its way, so it has to be brought up with the army.
// Nothing on the page and nothing to press; one line is said the first time. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { RamSally } from './sally.ts'

/** What is read of a siege's stage (private there; the test says so if it changes). */
export interface StageParts {
  followers?: readonly unknown[]
  h?: { announce?(text: string): void }
}

/** Each siege's own, for as long as its match is about. */
const sallies = new WeakMap<SiegeMatch, RamSally>()

const plugin: FeaturePlugin = {
  id: 'astra-siege-overhaul-finish-audit',
  label: 'Garrison against the rams',

  mount() {
    let live = true
    const leave = joinSieges((m) => {
      if (!live) return null
      const mine = new RamSally(m)
      sallies.set(m, mine)
      return mine
    })
    const proto = Stage3.prototype
    const { init, update } = proto
    // The followers are made in the stage's init: once they all are, the ram train is found among them.
    const linked: Stage3['init'] = function (this: Stage3) {
      init.call(this)
      const mine = live ? sallies.get(this.match) : undefined
      if (!mine) return
      const { followers, h } = this as unknown as StageParts
      if (followers) mine.link(followers)
      if (!mine.train) console.warn('Siege rams: no ram train in this siege; the garrison keeps its posts')
      if (h?.announce) mine.say = (text) => h.announce!(text)
    }
    // After the whole tick, so after the outposts and the field army have given their squads their own orders.
    const settled: Stage3['update'] = function (this: Stage3, dt) {
      update.call(this, dt)
      if (live) sallies.get(this.match)?.settle(dt)
    }
    proto.init = linked
    proto.update = settled
    return () => {
      live = false
      leave()
      if (proto.init === linked) proto.init = init
      if (proto.update === settled) proto.update = update
    }
  },
}

export default plugin
