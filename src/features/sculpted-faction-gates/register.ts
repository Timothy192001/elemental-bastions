// The War Gate of the walkable cities as a sculpted fortress entrance, each faction its own. No controls, nothing on the
// screen. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { SculptedGates } from './gates.ts'

let gates: SculptedGates | null = null

const plugin: FeaturePlugin & { readonly gates: SculptedGates | null } = {
  id: 'sculpted-faction-gates',
  label: 'Sculpted faction gates',

  mount() {
    // Every walkable city is met as it has been built: behind its loading page, before the walker is told what is solid
    // and before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const failed = (e: unknown): null => {
      // (the city opens with its plain gate)
      console.warn('sculpted gates', e)
      return null
    }
    const sculpted: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./gates.ts').catch(failed) : null
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (closed while it was being built: its scene is empty)
      if (whole && made && live && this.scene.children.length) {
        gates?.dispose()
        try {
          const mine: SculptedGates = (gates = new made.SculptedGates(this, getSettings().reduceMotion, () => {
            if (gates === mine) gates = null
          }))
        } catch (e) {
          failed(e)
        }
      }
      return whole
    }
    proto.build = sculpted
    return () => {
      live = false
      if (proto.build === sculpted) proto.build = build
      gates?.dispose()
    }
  },

  // A city that was left takes its gates along; this is for one that was not told. (The base's own screens lie over a
  // city that is still there under them.)
  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit' && mode !== 'base') gates?.dispose()
  },

  /** What stands now, for checks. */
  get gates() {
    return gates
  },
}

export default plugin
