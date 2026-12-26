// A small night watch in the starter base: two guards with lanterns walk along the foot of the yard's walls from dusk to
// dawn, and the yard's own lantern light turns warmer meanwhile. Nothing on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { NightWatch } from './watch.ts'

let watch: NightWatch | null = null

function end(): void {
  watch?.dispose()
  watch = null
}

const plugin: FeaturePlugin & { readonly watch: NightWatch | null } = {
  id: 'base-night-watch',
  label: 'Night watch in the base',

  mount(ctx) {
    // Met as the base has been built, behind its own loading page: the shaders are compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const watched: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./watch.ts').catch((e) => void console.warn('night watch', e)) : undefined
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (on a visit nobody walks this yard. Closed meanwhile: its scene is empty)
      if (whole && made && live && ctx.mode === 'city' && this.scene.children.length) {
        end()
        try {
          watch = new made.NightWatch(this, { calm: getSettings().reduceMotion })
        } catch (e) {
          // (the base opens without a watch)
          console.warn('night watch', e)
        }
      }
      return whole
    }
    proto.build = watched
    return () => {
      live = false
      if (proto.build === watched) proto.build = build
      end()
    }
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },

  /** The open base's, for checks. */
  get watch() {
    return watch
  },
}

export default plugin
