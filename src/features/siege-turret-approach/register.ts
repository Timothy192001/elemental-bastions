import { laneAt } from '../siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-turret-approach',
  label: 'Track each approach to a focused turret',
  modes: ['siege'],
  mount() {
    let live = true
    const read = Lines.prototype['read']
    const approach: typeof read = function (this: Lines, unit) {
      read.call(this, unit)
      if (!live || unit.request?.command !== 'focus-turrets' || unit.band.q.broken) return

      // Turret ids never match a wall section. Squads can take different
      // roads to one turret, then switch targets without a new request.
      // Count each on its current road before the line picks its leader.
      const plan = this.match.commander.plans.get(unit.band.id)
      if (plan?.order.command !== 'focus-turrets' || !plan.target?.up) return
      const at = unit.band.proxy
      unit.lane = laneAt(this.match.ground.field, at.x, at.z)
    }
    Lines.prototype['read'] = approach
    return () => {
      live = false
      if (Lines.prototype['read'] === approach) Lines.prototype['read'] = read
    }
  },
}

export default plugin
