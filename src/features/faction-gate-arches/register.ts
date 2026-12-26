// The way up to the starter base's War Gate, its Attack and Defend doors: an arch for each faction with carved panels,
// war banners and fires. No controls, nothing on the screen. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { GateArches } from './gate-arches.ts'

let arches: GateArches | null = null

const plugin: FeaturePlugin & { readonly arches: GateArches | null } = {
  id: 'faction-gate-arches',
  label: 'Faction gate arches',

  mount() {
    // Every walkable city is met as it has been built: behind its loading page, before the walker is told what is solid
    // and before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const failed = (e: unknown): null => {
      // (the city opens with the gate it had)
      console.warn('gate arches', e)
      return null
    }
    const arched: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./gate-arches.ts').catch(failed) : null
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (closed while it was being built: its scene is empty)
      if (whole && made && live && this.scene.children.length) {
        arches?.dispose()
        try {
          const mine: GateArches = (arches = new made.GateArches(this, getSettings().reduceMotion, () => {
            if (arches === mine) arches = null
          }))
        } catch (e) {
          failed(e)
        }
      }
      return whole
    }
    proto.build = arched
    return () => {
      live = false
      if (proto.build === arched) proto.build = build
      arches?.dispose()
    }
  },

  // A city that was left takes its arch along; this is for one that was not told. (The base's own screens lie over a
  // city that is still there under them.)
  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit' && mode !== 'base') arches?.dispose()
  },

  /** What stands now, for checks. */
  get arches() {
    return arches
  },
}

export default plugin
