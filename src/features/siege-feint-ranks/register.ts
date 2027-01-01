import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import { roads } from '../siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-feint-ranks',
  label: 'Bring the rear squads to the Feint rally point',
  modes: ['siege'],
  mount() {
    let live = true
    // A manual Hold is also a regroup. Only follow the exact request
    // accepted for the main force while the shield squad draws the guards.
    const gatherings = new WeakMap<CommandRequest, number>()
    const issue = BattlePlans.prototype['issue']
    const gather = BattlePlans.prototype['issue'] = function (this: BattlePlans, request) {
      const result = issue.call(this, request)
      if (live && result.ok && this.plan === 'feint' && this.part === 'gather' && request.command === 'regroup') {
        gatherings.set(request, roads.indexOf(this['main']))
      }
      return result
    }

    const read = Lines.prototype['read']
    const align = Lines.prototype['read'] = function (this: Lines, unit) {
      const previous = unit.request
      read.call(this, unit)
      if (!live || !unit.request || previous === unit.request || unit.action !== 'regroup') return
      const lane = gatherings.get(unit.request)
      if (lane === undefined) return

      // A third slot can fall outside the line reader's 8 m window at
      // the fork. Keep the commander's spacing instead of holding at camp.
      const route = this.match.commander.plans.get(unit.band.id)
      if (!route || route.lost || route.end.z <= unit.band.proxy.z) return
      unit.lane = lane
      unit.hold.x = route.end.x
      unit.hold.z = route.end.z
    }
    return () => {
      live = false
      if (Lines.prototype['read'] === align) Lines.prototype['read'] = read
      if (BattlePlans.prototype['issue'] === gather) BattlePlans.prototype['issue'] = issue
    }
  },
}

export default plugin
