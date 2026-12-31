// The ground an enemy elemental fighter or champion is about to strike in a siege, drawn as ground that gives way inside a slim
// line, where it was a glowing plate that burnt out to white, and a flat white sheet once struck. Looks only: `BossGroundFx`
// still says where, how wide and when. See README.md.
import { BossGroundFx } from '../../bases/city-expansion/faction-siege-bosses/bossGroundFx.ts'
import type { FeaturePlugin } from '../types.ts'
import { dress, undressAll } from './dress.ts'

const plugin: FeaturePlugin = {
  id: 'siege-told-ground',
  label: 'Siege warnings on the ground',

  mount() {
    BossGroundFx.onMade = dress
    return () => {
      if (BossGroundFx.onMade === dress) BossGroundFx.onMade = null
      undressAll()
    }
  },
}

export default plugin
