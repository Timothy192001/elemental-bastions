import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { MATCH } from '../../bases/integration/stage3/match.ts'
import { issueCommand, type CommandRequest } from '../../bases/siege/commands/index.ts'
import { weakest } from '../clean-hud-orders/rules.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-focus-breach',
  label: 'Focus the weakest wall after the last turret falls',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      let focused = false
      let section: string | null = null
      const detached = new Set<string>()
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        if (!live || !result.ok || m.stage !== 'outer') return result
        if (!request.squads) {
          focused = request.command === 'focus-turrets'
          section = null
          detached.clear()
        } else if (focused) {
          for (const id of result.squads) detached.add(id)
        }
        return result
      }

      // At the regular idle check, before squads pick their nearest walls,
      // use the same target as pressing Focus Target with no guns left.
      // Keep that choice for reserves even if another wall takes damage.
      const carryOn = m['carryOn']
      m['carryOn'] = dt => {
        if (live && focused && m.stage === 'outer' && m['idleT'] + dt >= MATCH.idle
          && !m.scene.turrets.some(t => t.up)) {
          if (!section || m.sectionShare(section) <= 0) section = weakest(m)
          if (section) {
            for (const squad of m.scene.squads) {
              const id = squad.id
              if (detached.has(id) || m.commander.orders.get(id)?.task !== 'hold') continue
              // As in carryOn, respect each squad's cooldown and path. Leave
              // the player's last command intact for the tray and reserves.
              const order: CommandRequest = { command: 'attack-wall', squads: [id], target: section }
              if (issueCommand(m.commander, m.scene, order).ok) m['told'].set(id, order)
            }
          }
        }
        carryOn.call(m, dt)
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
