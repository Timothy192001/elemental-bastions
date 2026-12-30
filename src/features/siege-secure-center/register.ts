import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-secure-center',
  label: 'Hold secured positions at Center',
  modes: ['siege'],
  mount() {
    let live = true
    const direct = Lines.prototype['direct']
    const secure: typeof direct = function (this: Lines, unit, dt) {
      // The line reader checks the accepted request each tick. Hold and
      // Retreat also use regroup, but only Center has this lane action.
      if (!live || unit.action !== 'center' || unit.request?.command !== 'regroup'
        || !this.match.commander.plans.get(unit.band.id)?.arrived) {
        return direct.call(this, unit, dt)
      }

      // Ignore the pursuit target for this squad's steering decision only.
      // Keep the normal approach and defend the assigned slot while the
      // other squads arrive. Morale breaks and close combat still run.
      const lane = this.lanes[unit.lane]
      const guard = lane.guard
      lane.guard = null
      try {
        direct.call(this, unit, dt)
      } finally {
        lane.guard = guard
      }
    }
    Lines.prototype['direct'] = secure
    return () => {
      live = false
      if (Lines.prototype['direct'] === secure) Lines.prototype['direct'] = direct
    }
  },
}

export default plugin
