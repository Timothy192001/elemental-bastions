// Forged eaves, frost, cornices and finials on the houses of the walkable city, each faction its own. No controls, nothing
// on the screen's edge. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import type { CityTrim } from './trim.ts'

let trim: CityTrim | null = null

const plugin: FeaturePlugin & { readonly trim: CityTrim | null } = {
  id: 'city-architectural-trim',
  label: 'City architectural trim',

  mount() {
    // Every city is met as it is built, behind its own loading page and before its shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const dressed: CityWorld['build'] = async function (this: CityWorld, rest) {
      // (the city opens with plain houses if anything goes wrong here)
      const failed = (e: unknown): null => {
        console.warn('city trim', e)
        return null
      }
      const ready = live ? import('./trim.ts').then(async (m) => ({ m, painted: await m.paintTrim(this) })).catch(failed) : null
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      if (whole && made && live && this.scene.children.length) {
        trim?.dispose()
        try {
          const mine: CityTrim = (trim = new made.m.CityTrim(this, made.painted, () => {
            if (trim === mine) trim = null
          }))
        } catch (e) {
          failed(e)
        }
      }
      return whole
    }
    proto.build = dressed
    return () => {
      live = false
      if (proto.build === dressed) proto.build = build
      trim?.dispose()
    }
  },

  // a city that was left takes its trim along; this is for one that was not told
  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit') trim?.dispose()
  },

  /** What is on the city now, for checks. */
  get trim() {
    return trim
  },
}

export default plugin
