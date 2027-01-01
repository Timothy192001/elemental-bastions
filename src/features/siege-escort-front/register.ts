import { laneAt } from '../siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-escort-front',
  label: 'Count rallied squads on the road they occupy',
  modes: ['siege'],
  mount() {
    let live = true
    const proto = Lines.prototype
    const read = proto['read']
    const track = proto['read'] = function (this: Lines, unit) {
      read.call(this, unit)
      if (!live || (unit.action !== 'rally' && unit.action !== 'follow-hero')) return

      // Rally can cross several roads on one request. Use the squad's
      // position before the line chooses its leader and counts strength.
      // The hero may already be a road ahead of the trailing files.
      const { id, proxy, q } = unit.band
      if (q.broken || unit.retreat || this.match.commander.orders.get(id)?.command !== 'follow-hero') return
      unit.lane = laneAt(this.match.ground.field, proxy.x, proxy.z)
    }
    return () => {
      live = false
      if (proto['read'] === track) proto['read'] = read
    }
  },
}

export default plugin
