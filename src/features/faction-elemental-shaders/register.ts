// Faction water, ice and lava (OV-76): flowing troughs and basins in the walkable cities, rimmed in ice, basalt, banded rock
// or marble, and running canals and lava gutters in the cities of the match field. No controls. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityLiquids } from './city.ts'
import { FieldLiquids } from './field.ts'
import { qualityFor } from './looks.ts'

let city: CityLiquids | null = null
let field: FieldLiquids | null = null

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const plugin: FeaturePlugin & { readonly city: CityLiquids | null; readonly field: FieldLiquids | null } = {
  id: 'faction-elemental-shaders',
  label: 'Faction water, ice and lava',

  mount(ctx: FeatureContext) {
    let live = true
    field = new FieldLiquids(ctx.scene, {
      quality: () => qualityFor(phone(), ctx.hook<{ tier: string }>('perfInfo').tier),
      calm: getSettings().reduceMotion,
    })
    // Every walkable city is met as it has been built: behind its loading screen, before the walker is told what is solid
    // and before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    const filled: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      // (closed while it was being built: its scene is empty)
      if (whole && live && this.scene.children.length) {
        city?.dispose()
        try {
          const mine: CityLiquids = (city = new CityLiquids(this, { quality: qualityFor(phone(), this.quality), calm: getSettings().reduceMotion }, () => {
            if (city === mine) city = null
          }))
        } catch (e) {
          // (the city opens without them)
          console.warn('faction liquids', e)
        }
      }
      return whole
    }
    proto.build = filled
    return () => {
      live = false
      if (proto.build === filled) proto.build = build
      city?.dispose()
      field?.dispose()
      city = field = null
    }
  },

  update(ctx, dt) {
    if (city) city.update(dt)
    else if (field && !ctx.paused) field.update(dt)
  },

  /** What flows now, for checks. */
  get city() {
    return city
  },
  get field() {
    return field
  },
}

export default plugin
