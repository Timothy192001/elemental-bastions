import { issueCommand, type CommandRequest, type GroundNode } from '../../bases/siege/commands/index.ts'
import { Orders, type Party } from '../siege-bf-lane-orders/orders.ts'
import type { FeaturePlugin } from '../types.ts'

interface Position {
  request: CommandRequest
  destination: GroundNode
  rank: number
  ready: number
}

const plugin: FeaturePlugin = {
  id: 'siege-center-reserves',
  label: 'Reinforce the center when a squad falls',
  modes: ['siege'],
  mount() {
    let live = true
    const positions = new WeakMap<Party, Position>()
    const give = Orders.prototype.give
    const remember = Orders.prototype.give = function (this: Orders, action, id) {
      const why = give.call(this, action, id)
      if (!live || why !== null || id || action !== 'center' || this.match.o.player !== 'attacker') return why

      // Parties keep their slots across casualties. Save each destination
      // before arrival replaces the planned end with the actual stopping point.
      for (const party of this.parties) {
        const plan = this.match.commander.plans.get(party.id)
        if (!plan || party.action !== 'center' || !party.request) continue
        positions.set(party, {
          request: party.request,
          destination: { id: 'center-2', lane: 'center', x: plan.end.x, z: plan.end.z },
          rank: plan.rank,
          ready: plan.readyAt.regroup ?? 0,
        })
      }
      return why
    }

    const step = Orders.prototype.step
    const reinforce = Orders.prototype.step = function (this: Orders) {
      const revision = this.revision
      step.call(this)
      const m = this.match
      if (!live || revision === this.revision || m.stage !== 'outer' || m.result) return
      const c = m.commander
      for (const party of this.parties) {
        const id = party.id
        if (!id || party.request || m['told'].has(id)) continue
        const place = positions.get(party)
        if (!place || place.request !== m['last'] || c.orders.get(id)?.task !== 'hold') continue

        // Restrict the gathering place for this reserve only. The planner
        // still uses the full road graph, including the long approach.
        const ground = { ...c.ground, nodes: [place.destination], rally: undefined }
        const result = issueCommand({ ...c, ground }, m.scene, { command: 'regroup', squads: [id] })
        if (!result.ok) continue
        const plan = c.plans.get(id)!
        plan.rank = place.rank
        plan.readyAt.regroup = place.ready
        // The drawer and battle lines follow the same accepted request.
        m['told'].set(id, place.request)
        party.request = place.request
        party.lane = party.action = 'center'
      }
    }
    return () => {
      live = false
      if (Orders.prototype.step === reinforce) Orders.prototype.step = step
      if (Orders.prototype.give === remember) Orders.prototype.give = give
    }
  },
}

export default plugin
