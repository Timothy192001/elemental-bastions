// World realism: close-up surfaces, light, haze and drifting air for the walkable cities of all four factions, and a
// touch of the same light on a match's field. Nothing on the page, nothing to press. See README.md.
import { toFaction } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import type { RealCity } from './city.ts'
import { aroundDraw, FieldLight } from './light.ts'

let live: RealCity | null = null
let field: { enter(mode: string): void; dispose(): void } | null = null

const NOT_A_MATCH = new Set(['menu', 'city', 'visit', 'base'])
const WALKED = new Set(['city', 'visit'])

const plugin: FeaturePlugin & { readonly city: RealCity | null } = {
  id: 'world-realism-v2',
  label: 'World realism',

  mount(ctx) {
    // Each walkable city is met as it is built, behind its loading page: the features mounted before have dressed their
    // walls and floors by the time theirs returns, and the city compiles its shaders right after.
    const proto = CityWorld.prototype
    const { build } = proto
    let mounted = true
    let share = 1
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = !mounted ? null : import('./city.ts').then((m) => m.prepareCity(this)).catch((e) => {
        console.warn('world realism', e)
        return null
      })
      const [whole, dress] = await Promise.all([build.call(this, rest), ready])
      if (!whole || !dress || !mounted || !this.scene.children.length) return whole
      live?.dispose()
      try {
        const mine: RealCity = (live = dress(() => {
          if (live === mine) live = null
        }))
        mine.particles(share)
      } catch (e) {
        // (the city opens as it was)
        console.warn('world realism', e)
      }
      return whole
    }
    proto.build = prepare

    // the settings drawer's Particles; it comes in the drawer's own download
    let quiet: (() => void) | null = null
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
      if (!mounted) return
      const tell = (): void => {
        share = PARTICLE_SHARE[baseSettings.get().particles]
        live?.particles(share)
      }
      quiet = baseSettings.onChange(tell)
      tell()
    }).catch((e) => console.warn('world realism: no settings', e))

    const light = ctx.scene ? new FieldLight(ctx.scene, () => toFaction(ctx.element)) : null
    let off: (() => void) | null = null
    field = {
      enter(mode) {
        off?.()
        off = null
        if (light && !NOT_A_MATCH.has(mode) && light.find()) off = aroundDraw(ctx.scene, () => light.wear(), () => light.bare())
      },
      dispose: () => off?.(),
    }

    return () => {
      mounted = false
      if (proto.build === prepare) proto.build = build
      quiet?.()
      live?.dispose()
      field?.dispose()
      live = field = null
    }
  },

  update(ctx, dt) {
    if (live && !ctx.paused) live.step(dt)
  },

  onModeChange(_ctx, mode) {
    field?.enter(mode)
    if (!WALKED.has(mode)) live?.dispose()
  },

  /** The city being walked, for checks. */
  get city() {
    return live
  },
}

export default plugin
