// Warm light in the walkable city, also when visited: hanging lanterns over the avenue and by the War Gate, and lamplight
// behind the windows as it grows dark. No controls. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CityLanterns } from './city.ts'

let lanterns: CityLanterns | null = null

function end(): void {
  lanterns?.dispose()
  lanterns = null
}

const plugin: FeaturePlugin & { readonly lanterns: CityLanterns | null } = {
  id: 'city-warm-lantern-glow',
  label: 'Warm lanterns and lit windows in the city',

  mount() {
    // Hung as a city is finished, behind its own loading page: the shaders are compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const lit: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./city.ts').catch((e) => void console.warn('lanterns unavailable', e)) : undefined
      const [whole, m] = await Promise.all([build.call(this, rest), ready])
      if (whole && m && live) {
        end()
        try {
          lanterns = new m.CityLanterns(this, getSettings().reduceMotion)
        } catch (e) {
          // (a city without them is better than none)
          console.warn('lanterns unavailable', e)
        }
      }
      return whole
    }
    proto.build = lit
    return () => {
      live = false
      if (proto.build === lit) proto.build = build
      end()
    }
  },

  update(_ctx, dt) {
    lanterns?.update(dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit') end()
  },

  /** The open city's, for checks. */
  get lanterns() {
    return lanterns
  },
}

export default plugin
