// The walls and battlements of the walkable city, also when visited, in coursed stone of their faction. No controls.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'city-wall-stone-detail',
  label: 'City wall stone detail',
  mount() {
    // While the city is built, behind its own loading page: the shaders are compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    let off: (() => void) | undefined
    const dressed: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live
        ? import('./city.ts').then((m) => m.prepareWalls(this)).catch((e) => void console.warn('wall stone unavailable', e))
        : undefined
      const [whole, lay] = await Promise.all([build.call(this, rest), ready])
      if (whole && lay && live) off = lay()
      return whole
    }
    proto.build = dressed
    return () => {
      live = false
      if (proto.build === dressed) proto.build = build
      off?.()
    }
  },
}

export default plugin
