import { laneAt } from '../../bases/siege/field/index.ts'
import { PLAN } from '../siege-battle-plans/rules.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// A wing already on its road counts as formed past the first junction.
// While it waits for the other wing, muster at the furthest road point
// the whole group has reached. Leave bypasses and assault positions clear.
function forwardPost(plan: BattlePlans, squads: readonly string[], first: string): string {
  const { bands, commander, ground } = plan.match
  const start = commander.nodes.get(first)
  if (!start?.lane || !squads.length) return first
  const field = ground.field
  let rear = Infinity
  for (const id of squads) {
    const at = bands.get(id)?.proxy
    if (!at || laneAt(field, at.x, at.z) !== start.lane) return first
    rear = Math.min(rear, at.z)
  }

  let best = start
  for (const point of field.waypoints) {
    if (point.lane === start.lane && point.kind === 'road' && point.z > best.z && point.z <= rear + PLAN.near) {
      best = point
    }
  }
  return best.id
}

const plugin: FeaturePlugin = {
  id: 'siege-pincer-staging',
  label: 'Form a Pincer near ground already gained',
  mount() {
    let live = true
    const issue = BattlePlans.prototype['issue']
    const stage = BattlePlans.prototype['issue'] = function (this: BattlePlans, request) {
      if (!live || this.plan !== 'pincer' || this.part !== 'gather' || request.command !== 'regroup'
        || !request.squads) return issue.call(this, request)

      // BattlePlans supplies one rally point for this party only. Keep the
      // commander's route finding, file spacing and squad cooldowns intact.
      const ground = this.match.commander.ground
      const rally = ground.rally
      if (rally?.length !== 1) return issue.call(this, request)
      const post = forwardPost(this, request.squads, rally[0])
      if (post === rally[0]) return issue.call(this, request)
      try {
        ground.rally = [post]
        const result = issue.call(this, request)
        if (result.ok || result.reason !== 'no-way') return result
      } finally {
        ground.rally = rally
      }
      return issue.call(this, request)
    }
    return () => {
      live = false
      if (BattlePlans.prototype['issue'] === stage) BattlePlans.prototype['issue'] = issue
    }
  },
}

export default plugin
