import { BattlePlans } from '../siege-battle-plans/siege.ts'
import { laneAt, roads } from '../siege-bf-battle-line-ai/ground.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-feint-road',
  label: 'Wait for the Feint decoy to reach its road',
  modes: ['siege'],
  mount() {
    let live = true
    const proto = BattlePlans.prototype
    const nearWall = proto['nearWall']
    const ready = proto['nearWall'] = function (this: BattlePlans, party, reach) {
      const near = nearWall.call(this, party, reach)
      if (!live || !near || this.plan !== 'feint' || party !== 1) return near

      // A Feint started beside the wall can have every squad on the
      // same road. The lone decoy must draw guards away from that road.
      // Keep the normal release if it fell or the player reassigned it.
      const { bands, ground, scene } = this.match
      for (let i = 0; i < scene.squads.length; i++) {
        const id = scene.squads[i].id
        if (this['members'].get(id)?.party !== party) continue
        const band = bands.get(id)
        if (!band?.q.members.length) continue
        const { x, z } = band.proxy
        return roads[laneAt(ground.field, x, z)] === this['lure']
      }
      return near
    }
    return () => {
      live = false
      if (proto['nearWall'] === ready) proto['nearWall'] = nearWall
    }
  },
}

export default plugin
