// Faction surface shimmer: foam and mirrored sky on Tide's water and ice, molten fissures and embers in Flame's channels,
// dust ribbons and mica on Stone's courts, mist and streams of lit air round Gale's terraces. No controls. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityShimmer } from './city.ts'
import { FieldShimmer } from './field.ts'
import type { ShimmerQuality } from './looks.ts'

/** Seconds between two questions after the game's own quality. */
const TIER = 2

let city: CityShimmer | null = null
let field: FieldShimmer | null = null
/** the settings drawer's share of particles */
let particles = 1
let quality: ShimmerQuality = 'low'
let wait = 0

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const plugin: FeaturePlugin & { readonly city: CityShimmer | null; readonly field: FieldShimmer | null } = {
  id: 'faction-surface-shimmer',
  label: 'Faction surface shimmer',

  mount(ctx: FeatureContext) {
    let live = true
    let stop: (() => void) | null = null
    wait = 0
    field = new FieldShimmer(ctx.scene, { lite: phone(), calm: getSettings().reduceMotion })
    // (the drawer's one store; it comes in the drawer's own download)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (!live) return
      const tell = (): void => void (particles = PARTICLE_SHARE[baseSettings.get().particles])
      stop = baseSettings.onChange((_now, changed) => {
        if (changed.includes('particles')) tell()
      })
      tell()
    }).catch((e) => console.warn('surface shimmer: no settings', e))

    // Every walkable city is met as it is built: after the features that dress its floors, before its shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (whole && live && this.scene.children.length) {
        city?.dispose()
        city = null
        try {
          city = new CityShimmer(this, {
            quality: phone() ? 'low' : this.quality, calm: getSettings().reduceMotion, share: () => particles * LOAD_SHED.share,
          })
        } catch (e) {
          // (the city opens with its plain surfaces)
          console.warn('surface shimmer', e)
        }
      }
      return whole
    }
    proto.build = prepare
    return () => {
      live = false
      stop?.()
      if (proto.build === prepare) proto.build = build
      city?.dispose()
      field?.dispose()
      city = field = null
    }
  },

  update(ctx, dt) {
    if (city?.over) city = null
    if (!field || ctx.mode === 'city' || ctx.mode === 'visit' || ctx.mode === 'base') return
    if ((wait -= dt) <= 0) {
      wait = TIER
      const { tier } = ctx.hook<{ tier: string }>('perfInfo')
      quality = phone() || tier === 'low' ? 'low' : tier === 'high' ? 'high' : 'medium'
    }
    field.update(ctx.paused ? 0 : dt, quality, particles * LOAD_SHED.share)
  },

  /** What is dressed now, for checks. */
  get city() {
    return city
  },
  get field() {
    return field
  },
}

export default plugin
