import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-squad-withdrawal',
  label: 'Bring fighting squads back to camp on Retreat',
  mount() {
    let live = true
    const retreats = new WeakSet<CommandRequest>()

    // Retreat alone restricts regroup to the camp muster points. The tray
    // restores the normal list as soon as the commander answers.
    const command = SiegeMatch.prototype.command
    const issue = SiegeMatch.prototype.command = function (this: SiegeMatch, request) {
      const result = command.call(this, request)
      if (live && result.ok && request.command === 'regroup' && this.stage === 'outer' && this.o.player === 'attacker') {
        const rally = this.commander.ground.rally
        const points = this.ground.field.waypoints
        if (rally?.length && rally.every(id => points.some(p => p.id === id && p.kind === 'muster'))) {
          retreats.add(request)
        } else retreats.delete(request)
      }
      return result
    }

    // Battle lines normally turn regroup into a hold at the nearest post.
    // Track each squad's next road waypoint instead, through to its own
    // camp slot. A new order for one squad releases just that squad.
    const send = Lines.prototype['send']
    const route: typeof send = function (this: Lines, unit, x, z, post) {
      if (live && unit.action === 'regroup' && !unit.retreat && unit.request && retreats.has(unit.request)) {
        const order = this.match.commander.orders.get(unit.band.id)
        // On arrival the commander clears the command and holds the
        // squad where it stopped. Don't snap back to the old firing post.
        if (order && (order.command === 'regroup' || order.task === 'hold')) {
          return send.call(this, unit, order.x, order.z)
        }
      }
      return send.call(this, unit, x, z, post)
    }
    Lines.prototype['send'] = route
    return () => {
      live = false
      if (Lines.prototype['send'] === route) Lines.prototype['send'] = send
      if (SiegeMatch.prototype.command === issue) SiegeMatch.prototype.command = command
    }
  },
}

export default plugin
