import { PLAN } from '../siege-battle-plans/rules.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// The main force can reach its road well before the Feint's shield
// squad draws the defenders. Wait at the last junction they share.
function muster(plans: BattlePlans, squads: readonly string[], first: string): string {
  const { commander, ground, bands } = plans.match
  let best = commander.nodes.get(first)
  if (!best?.lane) return first
  // Beyond the first fork the battle line holds each squad near its
  // current post. A straggler must still get the order to leave camp.
  roads: for (const point of ground.field.waypoints) {
    // Stay on the assigned road. Bypasses and assault positions are
    // for travel and the strike, never for waiting on the other party.
    if (point.kind !== 'road' || point.lane !== best.lane || point.z <= best.z) continue
    for (const id of squads) {
      const squad = bands.get(id)?.proxy
      if (!squad) return first
      // Progress on another road must not draw this party across the field.
      const dx = squad.x - point.x
      const dz = Math.max(0, point.z - squad.z)
      if (dx * dx + dz * dz > PLAN.near * PLAN.near) continue roads
    }
    best = point
  }
  return best.id
}

const plugin: FeaturePlugin = {
  id: 'siege-feint-muster',
  label: 'Keep the main force forward during a Feint',
  mount() {
    let live = true
    const issue = BattlePlans.prototype['issue']
    const gather: typeof issue = function (this: BattlePlans, request) {
      if (!live || this.plan !== 'feint' || this.part !== 'gather'
        || request.command !== 'regroup' || !request.squads?.length) {
        return issue.call(this, request)
      }
      // The plan temporarily selects one rally point per party. Keep the
      // commander's normal routing, formation slots and cooldown checks.
      const { ground } = this.match.commander
      const { rally } = ground
      if (rally?.length !== 1) return issue.call(this, request)
      const at = muster(this, request.squads, rally[0])
      if (at === rally[0]) return issue.call(this, request)
      ground.rally = [at]
      try {
        const result = issue.call(this, request)
        if (result.ok || result.reason !== 'no-way') return result
      } finally {
        ground.rally = rally
      }
      // A closed approach must not turn the feint into an early assault.
      return issue.call(this, request)
    }
    BattlePlans.prototype['issue'] = gather
    return () => {
      live = false
      if (BattlePlans.prototype['issue'] === gather) BattlePlans.prototype['issue'] = issue
    }
  },
}

export default plugin
