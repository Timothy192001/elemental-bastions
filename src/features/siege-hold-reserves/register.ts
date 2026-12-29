import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { issueCommand, type CommandRequest } from '../../bases/siege/commands/index.ts'
import type { FeaturePlugin } from '../types.ts'

interface Place {
  squad: string
  x: number
  z: number
  ready: number
}

const plugin: FeaturePlugin = {
  id: 'siege-hold-reserves',
  label: 'Send reserves to gaps in the held line',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      const c = m.commander
      const line: Place[] = []
      let hold: CommandRequest | null = null
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        if (!live || !result.ok || request.squads || m.stage !== 'outer') return result

        // Only army Hold opens every road point. Retreat and the squad
        // wheel restrict regroup to a set of rally points.
        line.length = 0
        hold = request.command === 'regroup' && !c.ground.rally ? request : null
        if (hold) {
          // Save places before arrival replaces the plan's end with the
          // squad's actual position. A later loss can leave any rank empty.
          for (const squad of result.squads) {
            const p = c.plans.get(squad)!
            line[p.rank] = { squad, x: p.end.x, z: p.end.z, ready: p.readyAt.regroup! }
          }
        }
        return result
      }

      const carryOn = m['carryOn']
      m['carryOn'] = dt => {
        carryOn.call(m, dt)
        if (!live || !hold || m.stage !== 'outer' || m['idleT'] !== 0 || m['last'] !== hold) return
        for (const s of m.scene.squads) {
          if (m['told'].has(s.id) || c.orders.get(s.id)?.task !== 'hold') continue
          const place = line.find(p => !m.bands.get(p.squad)?.q.members.length)
          if (!place) break

          // Give the route planner one destination for this reserve only.
          // Keep the real road graph and leave every survivor's plan alone.
          const node = { id: place.squad, lane: null, x: place.x, z: place.z }
          const ground = { ...c.ground, nodes: [node], rally: undefined }
          const result = issueCommand({ ...c, ground }, m.scene, { command: 'regroup', squads: [s.id] })
          if (!result.ok) continue

          // Filling a gap is part of the original order, so it must not
          // restart the player's four-second cooldown.
          c.plans.get(s.id)!.readyAt.regroup = place.ready
          m['told'].set(s.id, hold)
          place.squad = s.id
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
