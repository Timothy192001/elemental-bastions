// The city's people walk like people: an easy stride, arms swinging against the legs and clear of the clothes. For
// citizens, guards, patrols and recruits; the player's hero has a body of another kind and is not touched. See README.md.
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import { wearGait } from './live.ts'

const plugin: FeaturePlugin = {
  id: 'npc-citizen-natural-gait',
  label: 'Natural gait of citizens and soldiers',

  mount() {
    let live = true
    let undo: (() => void) | null = null
    let failed = false
    const { update: turn } = CityWorld.prototype
    // The class of the townsfolk's system is not handed out: the first city that takes a step leads to it. From then on
    // everybody walks this way, in every city, so the city need not be watched any longer.
    const release = (): void => {
      if (CityWorld.prototype.update === turns) CityWorld.prototype.update = turn
    }
    const turns = (CityWorld.prototype.update = function (this: CityWorld, dt, player, camera, renderer): void {
      if (live && !undo && !failed) {
        const own = Object.values(this['districts']).map((d) => d?.citizens).find((c): c is LivingCitizensSystem => !!c)
        // (this runs inside the city's own frame: it must never stop it)
        try {
          if (own) undo = wearGait(own)
        } catch (e) {
          failed = true
          console.error('npc-citizen-natural-gait', e)
        }
        if (undo || failed) release()
      }
      turn.call(this, dt, player, camera, renderer)
    })
    return () => {
      live = false
      undo?.()
      release()
    }
  },
}

export default plugin
