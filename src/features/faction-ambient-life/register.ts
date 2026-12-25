// Faction ambient life: birds on rising air far beyond the walls, smoke from the outer quarter's chimneys and from behind the
// hills, and what each faction's own fires, walls and yards give off. No controls, nothing on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { AmbientLife } from './life.ts'

let life: AmbientLife | null = null

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function end(): void {
  life?.dispose()
  life = null
}

const plugin: FeaturePlugin & { readonly life: AmbientLife | null } = {
  id: 'faction-ambient-life',
  label: 'Faction ambient life',

  mount() {
    // Every walkable city (the player's own and one that is visited) is met as it is finished, behind its loading page: its
    // shaders are compiled right after that, these with them.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const alive: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (whole && live) {
        end()
        try {
          life = new AmbientLife(this, phone() ? 'low' : this.quality, getSettings().reduceMotion)
        } catch (e) {
          // (the city opens without it)
          console.warn('faction ambient life', e)
        }
      }
      return whole
    }
    proto.build = alive
    return () => {
      live = false
      if (proto.build === alive) proto.build = build
      end()
    }
  },

  /** The open city's, for checks. (It goes with its city: `AmbientLife` hears its scene being emptied.) */
  get life() {
    return life?.gone ? null : life
  },
}

export default plugin
