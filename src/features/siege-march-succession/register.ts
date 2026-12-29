import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { stepCommands, type CommandScene } from '../../bases/siege/commands/index.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-march-succession',
  label: 'Keep Siege squads moving when their lead squad falls',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null

      // Only the first member advances a group order. The next scene omits
      // empty squads, so the commander never sees that member reach zero.
      // Share the plans but isolate the clock and events from the live step.
      const losses = { ...m.commander, events: [] }
      const fallen = { id: '', soldiers: 0, x: 0, z: 0 }
      const scene: CommandScene = { ...m.scene, stage: 'outer', squads: [fallen] }
      const tell = m['tell']
      m['tell'] = (from, event) => {
        tell.call(m, from, event)
        if (!live || from !== 'siege' || event.type !== 'soldiers-fell' || m.stage !== 'outer'
          || !('squad' in event) || !event.squad) return
        const band = m.bands.get(event.squad)
        if (!band || band.q.side !== 'attack' || band.q.members.length) return
        const plan = m.commander.plans.get(band.id)
        if (!plan || plan.lost) return

        // Use normal loss handling once, without stepping the survivors
        // twice or reissuing their orders and restarting their cooldowns.
        fallen.id = band.id
        fallen.x = band.proxy.x
        fallen.z = band.proxy.z
        for (const e of stepCommands(losses, scene, 0)) tell.call(m, 'commands', e)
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
