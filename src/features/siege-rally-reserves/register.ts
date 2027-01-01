import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import type { FeaturePlugin } from '../types.ts'

const wait: CommandRequest = { command: 'regroup' }

const plugin: FeaturePlugin = {
  id: 'siege-rally-reserves',
  label: 'Let Siege reserves wait for the hero to return',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null

      // A failed Follow Hero would send a fresh squad to the wall and
      // mark it assigned forever. During the reserve check only, use the
      // existing stay-put fallback until the hero can accept an escort.
      // The check still runs for squads with orders of their own.
      const carryOn = m['carryOn']
      m['carryOn'] = dt => {
        const order = m['last']
        if (!live || order?.command !== 'follow-hero' || m.scene.hero?.up || m.stage !== 'outer') {
          return carryOn.call(m, dt)
        }
        m['last'] = wait
        try {
          carryOn.call(m, dt)
        } finally {
          m['last'] = order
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
