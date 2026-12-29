// Focus Target sends a group on to the next turret. Counter-fire forgets its aim
// when the first one falls. Follow the same group without issuing another order.
import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-focus-handoff',
  label: 'Keep ranged fire on the next turret',

  mount() {
    let active = true
    const leave = joinSieges((m) => {
      if (m.o.player !== 'attacker') return null

      // Separate parties can have different targets. Only the latest accepted
      // focus order owns the army's fire. Reassigned squads leave its group.
      const groupOf = (id: string) => m.commander.plans.get(id)?.group
      let group: ReturnType<typeof groupOf>
      const command = m.command
      m.command = (request) => {
        const result = command.call(m, request)
        if (active && result.ok && m.stage === 'outer') {
          if (request.command === 'focus-turrets') group = groupOf(result.squads[0])
          else if (!request.squads) group = null
        }
        return result
      }

      return {
        figures: [],
        step() {
          if (!active || !group || m.counter.focus !== null || m.stage !== 'outer') return
          const events = m.commander.events
          for (let i = 0; i < events.length; i++) {
            const e = events[i]
            if (e.type !== 'retarget' || groupOf(e.squad) !== group) continue

            // One event per squad, all for the same target. It may already
            // have fallen to another shot later in this step.
            const turrets = m.turrets.turrets
            for (let j = 0; j < turrets.length; j++) {
              const t = turrets[j]
              if (t.id === e.target && t.hp > 0 && t.phase !== 'destroyed') {
                m.counter.focus = t.id
                break
              }
            }
            return
          }
        },
      }
    })
    return () => {
      active = false
      leave()
    }
  },
}

export default plugin
