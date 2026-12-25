// The starter base's yard shows how far the base has come: victories raise war banners, soldiers bring tents, shields,
// arms and a longer marching file, the Citadel's tier brings the rest. Nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { ArmyCamp } from './camp.ts'
import type { Growth } from './rules.ts'

let camp: ArmyCamp | null = null
let refresh: (() => void) | null = null
/** the base's own screens lie over the city: `ctx.mode` stays 'city' under them */
let covered = false
/** what the player saw last of each faction's yard, until the page closes */
const seen = new Map<FactionId, Growth>()

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const plugin: FeaturePlugin & { readonly camp: ArmyCamp | null } = {
  id: 'base-growth-and-army-camp',
  label: 'Base growth and army camp',

  mount(ctx) {
    // Every walkable city is met as it has been built: behind its loading page, before the walker is told what is solid and
    // before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const grown: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? Promise.all([import('./camp.ts'), import('./state.ts')]).catch((e) => void console.warn('army camp', e)) : undefined
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (a base that is visited is somebody else's: how far it has come is not known here. Closed meanwhile: its scene is empty)
      if (whole && made && live && ctx.mode === 'city' && this.scene.children.length) {
        const [{ ArmyCamp }, { readGrowth }] = made
        const { faction } = this.plan
        camp?.dispose()
        try {
          const read = (): Growth => readGrowth(ctx, faction)
          const growth = read()
          const mine: ArmyCamp = (camp = new ArmyCamp(this, {
            growth, seen: seen.get(faction) ?? null, quality: phone() ? 'low' : this.quality, calm: getSettings().reduceMotion, read,
            ended: () => {
              seen.set(faction, mine.growth)
              if (camp === mine) camp = refresh = null
            },
          }))
          refresh = () => mine.grow(read())
        } catch (e) {
          // (the base opens as it was)
          console.warn('army camp', e)
        }
      }
      return whole
    }
    proto.build = grown
    return () => {
      live = false
      if (proto.build === grown) proto.build = build
      camp?.dispose()
    }
  },

  update() {
    if (!camp) return
    // back from the base's screens, where the Citadel may have grown and soldiers may have been trained
    const was = covered
    covered = stage2.isOpen
    if (was && !covered) refresh?.()
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') camp?.dispose()
  },

  /** What is out now, for checks. */
  get camp() {
    return camp
  },
}

export default plugin
