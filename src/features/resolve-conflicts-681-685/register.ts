import type { FeaturePlugin } from '../types.ts'
import { smoothTurns } from './direction.ts'
import { enliven } from './siege.ts'

// Both hooks live for the whole session. Calm movement keeps its original gait,
// and the crowd module loads only when the player attacks in a siege.
const plugin: FeaturePlugin = {
  id: 'resolve-conflicts-681-685',
  label: 'Fighter turns and living siege ranks',
  mount() {
    const stopTurns = smoothTurns()
    const ranks = enliven()
    return () => {
      ranks.undo()
      stopTurns()
    }
  },
}

export default plugin
