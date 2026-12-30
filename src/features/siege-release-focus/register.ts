import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-release-focus',
  label: 'Release turret focus when the last squad changes orders',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        const focus = m.counter.focus
        if (!live || !result.ok || focus === null || m.stage !== 'outer'
          || !request.squads || request.command === 'focus-turrets') return result

        // Army-wide orders already cancel focus. A battle plan can replace
        // the same army one party at a time, sometimes across a cooldown.
        // The commander has just refreshed the roster and committed this
        // party's orders. Keep the bonus while anyone still has this target.
        for (const squad of m.scene.squads) {
          const order = m.commander.orders.get(squad.id)
          if (squad.soldiers > 0 && order?.command === 'focus-turrets' && order.target?.id === focus) return result
        }
        m.counter.focus = null
        return result
      }
      return null
    })
    return () => {
      live = false
      leave()
    }
  },
}

export default plugin
