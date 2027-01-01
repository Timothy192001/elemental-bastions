// The rams, catapults, stakes, medic tents and supply wagons of a siege wear wood, canvas, iron and rope instead of flat colour.
// Looks only: nothing on the page, nothing in a frame. README.md.
import type { FeaturePlugin } from '../types.ts'
import { dress } from './dress.ts'
import { hewn } from './seam.ts'

const plugin: FeaturePlugin = {
  id: 'siege-hewn-works',
  label: 'Timber and canvas of the siege works',
  mount() {
    const was = hewn.dress
    hewn.dress = dress
    return () => {
      if (hewn.dress === dress) hewn.dress = was
    }
  },
}

export default plugin
