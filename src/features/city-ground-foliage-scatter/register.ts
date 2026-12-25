// Small things along the walls and kerbs of the walkable city: pebbles, tufts, drifts, flowers. No controls. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Scatter } from './scatter.ts'

let scatter: Scatter | null = null

const plugin: FeaturePlugin & { readonly scatter: Scatter | null } = {
  id: 'city-ground-foliage-scatter',
  label: 'City ground foliage scatter',

  mount() {
    // Every walkable city is met as it is built, before its shaders are compiled: nothing is compiled later on.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const strewn: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = import('./scatter.ts').catch((e) => {
        console.warn('city ground scatter', e)
        return null
      })
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      if (whole && made && live && this.scene.children.length) {
        scatter?.dispose()
        try {
          const mine: Scatter = (scatter = new made.Scatter(this, () => {
            if (scatter === mine) scatter = null
          }))
        } catch (e) {
          // (the city opens with bare ground)
          console.warn('city ground scatter', e)
        }
      }
      return whole
    }
    proto.build = strewn
    return () => {
      live = false
      if (proto.build === strewn) proto.build = build
      scatter?.dispose()
    }
  },

  /** The city's scatter, for checks. */
  get scatter() {
    return scatter
  },
}

export default plugin
