import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-reserve-orders',
  label: 'Reserves follow the army order',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      let army: CommandRequest | null = null
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        if (live && result.ok && !request.squads && m.stage === 'outer') army = request
        return result
      }

      // The tray reads last to show the latest command, even a detachment's.
      // Only substitute the army order while carryOn looks for unassigned
      // squads. Its existing individual orders and target checks still win.
      const carryOn = m['carryOn']
      m['carryOn'] = dt => {
        const latest = m['last']
        if (!live || !army || !latest?.squads) return carryOn.call(m, dt)
        m['last'] = army
        try {
          carryOn.call(m, dt)
        } finally {
          m['last'] = latest
        }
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
