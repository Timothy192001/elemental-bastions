// Faction atmosphere: the day and night of `src/art/faction-tokens.ts` on the walkable city and its Defend, and the
// settings drawer's Shadows and Particles made to work, there and in a match. And the city's depth: ice, molten rock and
// water one can look into, shadows by lamplight, and a skyline that stands clear of its haze. See README.md.
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import type { FactionId } from '../../bases/core/types.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plumes } from '../../game/plumes.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { CityDepth } from './city-depth.ts'
import { FactionAtmosphere } from './runtime.ts'
import { raiseSkyline } from './skyline.ts'

let on: FactionAtmosphere | null = null
let depth: CityDepth | null = null

const plugin: FeaturePlugin & { readonly depth: CityDepth | null } = {
  id: 'faction-atmosphere',
  label: 'Faction atmosphere',

  mount(ctx) {
    let button: HTMLElement | null = null
    const mine = (on = new FactionAtmosphere(ctx, {
      owns: (r) => !!r.domElement.parentElement?.classList.contains('ebct-root'),
      label() {
        if (!button?.isConnected) button = document.querySelector('.ebct-top [data-do="time"]')
        return button?.textContent ?? null
      },
      hour: () => ctx.hook<{ faction: FactionId; time: TimeOfDay } | null>('cityInfo'),
    }, plumes))
    let gone = false
    let shadows = true
    const lower = raiseSkyline()
    if (!lower) console.warn('faction atmosphere: the fog has changed, the skyline keeps the city\'s own')
    // Put on as a city is finished, behind its own loading page: its shaders are compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    const deep: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (!whole || gone) return whole
      try {
        depth?.dispose()
        depth = new CityDepth(this, { calm: getSettings().reduceMotion, shadows })
      } catch (e) {
        // (a city without it is better than none)
        console.warn('faction atmosphere: no depth', e)
      }
      return whole
    }
    proto.build = deep
    let stop: (() => void) | null = null
    // (the drawer's one store; it comes in the drawer's own download)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (gone) return
      const tell = (): void => {
        const { particles } = baseSettings.get()
        shadows = baseSettings.get().shadows
        if (depth) depth.shadows.on = shadows
        mine.wish({ shadows, particles: PARTICLE_SHARE[particles] })
      }
      stop = baseSettings.onChange((_now, changed) => {
        if (changed.includes('shadows') || changed.includes('particles')) tell()
      })
      tell()
    }).catch((e) => console.error('faction atmosphere: no settings', e))
    return () => {
      gone = true
      stop?.()
      if (proto.build === deep) proto.build = build
      lower?.()
      depth?.dispose()
      depth = null
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange(_ctx, mode) {
    on?.enter(mode === 'city')
    if (mode !== 'city' && mode !== 'visit') {
      depth?.dispose()
      depth = null
    }
  },

  /** The open city's, for checks. */
  get depth() {
    return depth
  },
}

export default plugin
