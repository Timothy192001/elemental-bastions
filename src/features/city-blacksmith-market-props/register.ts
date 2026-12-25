// Goods for the Blacksmith, the Marketplace and the Training Yard of the walkable cities: live coals and quenched tools,
// weapon racks and shields, crates and barrels, cloth and amphorae. No controls, nothing on the screen. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CityYards } from './yards.ts'

let yards: CityYards | null = null

const plugin: FeaturePlugin & { readonly yards: CityYards | null } = {
  id: 'city-blacksmith-market-props',
  label: 'Goods in the city yards',

  mount() {
    // Every walkable city is met as it has been built: behind its loading screen, before the walker is told what is solid
    // and before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const stocked: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = import('./yards.ts').catch((e) => {
        console.warn('city yard goods', e)
        return null
      })
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (closed while it was being built: its scene is empty)
      if (whole && made && live && this.scene.children.length) {
        yards?.dispose()
        try {
          const mine: CityYards = (yards = new made.CityYards(this, getSettings().reduceMotion, () => {
            if (yards === mine) yards = null
          }))
        } catch (e) {
          // (the city opens as it was)
          console.warn('city yard goods', e)
        }
      }
      return whole
    }
    proto.build = stocked
    return () => {
      live = false
      if (proto.build === stocked) proto.build = build
      yards?.dispose()
    }
  },

  update(_ctx, dt) {
    yards?.update(dt)
  },

  onModeChange(_ctx, mode) {
    // (the base's own screens lie over the city, which is still there under them)
    if (mode !== 'city' && mode !== 'visit' && mode !== 'base') yards?.dispose()
  },

  /** What is out now, for checks. */
  get yards() {
    return yards
  },
}

export default plugin
