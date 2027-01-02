import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { issueCommand, type CommandSquad } from '../../bases/siege/commands/index.ts'
import type { FeaturePlugin } from '../types.ts'

// Fill an empty road first, then reinforce the lightest assault. Count
// soldiers again for each arrival so simultaneous replacements spread out.
function reinforce(m: SiegeMatch, reserve: CommandSquad): void {
  const { scene, commander } = m
  let target: string | undefined
  let fewest = Infinity
  let nearest = Infinity
  for (const section of scene.sections) {
    if (!section.up) continue
    let strength = 0
    for (const squad of scene.squads) {
      const aim = commander.orders.get(squad.id)?.target
      if (aim?.kind === 'section' && aim.id === section.id) strength += squad.soldiers
    }
    const dx = section.x - reserve.x
    const dz = section.z - reserve.z
    const distance = dx * dx + dz * dz
    if (strength < fewest || (strength === fewest && distance < nearest)) {
      target = section.id
      fewest = strength
      nearest = distance
    }
  }
  if (!target) return
  // Scatter needs at least two squads. Give just the newcomer a route,
  // leaving the player's last order and the other squads' cooldowns intact.
  const request = { command: 'attack-wall' as const, squads: [reserve.id], target }
  if (issueCommand(commander, scene, request).ok) m['told'].set(reserve.id, request)
}

const plugin: FeaturePlugin = {
  id: 'siege-charge-reserves',
  label: 'Reinforce the Siege charge across the wall',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      // During the regular idle check, siege-reserve-orders exposes the
      // army order even if the latest instruction was for one squad.
      const carryOn = m['carryOn']
      m['carryOn'] = dt => {
        carryOn.call(m, dt)
        if (!live || m['idleT'] !== 0 || m.stage !== 'outer' || m.result) return
        const last = m['last']
        if (last?.command !== 'scatter' || last.squads) return
        for (const squad of m.scene.squads) {
          if (m['told'].has(squad.id) || m.commander.orders.get(squad.id)?.command) continue
          reinforce(m, squad)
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
