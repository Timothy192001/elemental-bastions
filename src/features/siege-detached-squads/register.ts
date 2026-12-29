import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-detached-squads',
  label: 'Keep the main ranks on their order when a squad breaks away',
  mount() {
    let live = true
    const request = Army.prototype['request']
    const main = Army.prototype['request'] = function (this: Army) {
      const latest = request.call(this)
      const m = this.match
      if (!live || !latest?.squads || m.stage !== 'outer' || m.o.player !== 'attacker') return latest

      // The wheel records even a single squad's order as the latest.
      // An army-wide order reached everyone, so any squads still carrying
      // an unrestricted request share the same one. Count soldiers, not
      // cards, as detachments and casualties change the size of the line.
      const squads = m.scene.squads
      let total = 0, standing = 0
      let army = latest
      for (let i = 0; i < squads.length; i++) {
        const squad = squads[i]
        total += squad.soldiers
        const order = m['told'].get(squad.id)
        if (order && !order.squads) {
          army = order
          standing += squad.soldiers
        }
      }
      // A tie, a new majority or a plan that assigns its own parties
      // keeps the usual priority. Never change the squads or the tray.
      return standing * 2 > total ? army : latest
    }
    return () => {
      live = false
      if (Army.prototype['request'] === main) Army.prototype['request'] = request
    }
  },
}

export default plugin
