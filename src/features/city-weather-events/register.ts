// Weather that comes and goes over the walkable city, each faction's own: ashfall and ember wind (Flame), snowfall and sea
// mist (Tide), golden motes and dust wind (Stone), petals and a leaf gale (Gale). A switch in Settings. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { WeatherSetting, showSetting } from './setting.ts'
import { CityWeather } from './weather.ts'

let weather: CityWeather | null = null
let home: CityWorld | null = null
let particles = 1
/** cities seen on this page: each visit's weather takes another course */
let visits = 0

function end(): void {
  weather?.dispose()
  weather = home = null
}

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const plugin: FeaturePlugin & { readonly weather: CityWeather | null } = {
  id: 'city-weather-events',
  label: 'City weather',

  mount() {
    const setting = new WeatherSetting((on) => weather?.setOn(on))
    const hide = showSetting(setting)
    let gone = false
    let failed = false
    let stop: (() => void) | null = null
    // (the drawer's one store; it comes in the drawer's own download)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (gone) return
      const tell = (): void => {
        particles = PARTICLE_SHARE[baseSettings.get().particles]
        weather?.setParticles(particles)
      }
      stop = baseSettings.onChange((_now, changed) => {
        if (changed.includes('particles')) tell()
      })
      tell()
    }).catch((e) => console.error('city weather: no settings', e))

    // No hook hands out the city's scene, but every step of a city goes through here, the first one behind its loading
    // screen, before its shaders are made. A city that waits (a screen over it, another tab) takes no step.
    const proto = CityWorld.prototype
    const { update } = proto
    const stepped: typeof update = (proto.update = function (this: CityWorld, dt, player, camera, renderer) {
      update.call(this, dt, player, camera, renderer)
      if (gone || failed) return
      // (this runs in the city's frame, where the registry cannot catch what goes wrong)
      try {
        if (home !== this || !weather || weather.over) {
          end()
          home = this
          const { faction } = this.plan
          weather = new CityWeather(this.scene, {
            faction, quality: phone() ? 'low' : this.quality, seed: this.plan.seed * 7919 + visits++ * 104729 + faction.charCodeAt(0),
            particles, calm: getSettings().reduceMotion, on: setting.on,
          })
        }
        weather.update(dt, this.view !== 'defend')
      } catch (e) {
        failed = true
        end()
        console.error('city weather is switched off', e)
      }
    })
    return () => {
      gone = true
      stop?.()
      hide()
      end()
      if (proto.update === stepped) proto.update = update
    }
  },

  update() {
    // (a visit ends on the list of bases, which is no other mode: the city is gone, and its weather with it)
    if (weather?.over) end()
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit') end()
  },

  /** What is over the city now, for checks. */
  get weather() {
    return weather
  },
}

export default plugin
