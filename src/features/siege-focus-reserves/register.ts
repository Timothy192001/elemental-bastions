import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { orderUnit, zoneState } from '../../bases/siege/inner/index.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-focus-reserves',
  label: 'Bring fresh squads to the focused core',
  mount() {
    let live = true
    const active = new WeakMap<SiegeMatch, { next: number; detached: Set<string> }>()
    const give = Tray.prototype.give
    const focus = Tray.prototype.give = function (this: Tray, id) {
      const before = this['given']
      give.call(this, id)
      const order = this['given']
      const m = this['match']
      if (!live || order === before || order?.stage !== 'inner' || m?.o.player !== 'attacker' || !m.inner) return
      active.delete(m)
      if (id !== 'focus' || !order.goal) return

      // Focus writes directly to squads. Tell the commander the player has
      // taken over so an opening tactic cannot reclaim them on its next step.
      const result = m.command({ command: 'attack-wall' })
      if (!result.ok) return
      for (const squad of result.squads) orderUnit(m.inner, squad, order.goal)
      if (m.inner.reserve > 0) active.set(m, { next: m.inner.units.length, detached: new Set() })
    }

    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        const plan = active.get(m)
        if (live && plan && result.ok) {
          // Even an explicit order to stay on auto belongs to the player.
          if (request.squads) for (const id of result.squads) plan.detached.add(id)
          else active.delete(m)
        }
        return result
      }
      return {
        figures: [],
        step() {
          const plan = active.get(m)
          const s = m.inner
          if (!live || !plan || !s || s.result || m.stage !== 'inner') return
          // Auto already goes to the Plaza. Once it falls, the default
          // advance occupies the Citadel instead of striking its core.
          if (plan.next === s.units.length || !zoneState(s, 'citadel').open) return
          while (plan.next < s.units.length) {
            const u = s.units[plan.next++]
            if (u.side === 'attacker' && u.soldiers && u.order === 'auto' && !plan.detached.has(u.id)) {
              orderUnit(s, u.id, 'core')
            }
          }
          if (!s.reserve) active.delete(m)
        },
      }
    })
    return () => {
      live = false
      leave()
      if (Tray.prototype.give === focus) Tray.prototype.give = give
    }
  },
}

export default plugin
