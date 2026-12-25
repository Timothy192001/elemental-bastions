// The walkable base's yard grows with the base: open trodden earth at first, then flagstone walkways, corner lanterns and
// wider awnings, then carved banners, braziers and dressed stone. Nothing on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { tierOf, type Tier } from './rules.ts'
import type { TierYard } from './yard.ts'

let yard: TierYard | null = null
/** the base's own screens lie over the city: `ctx.mode` stays 'city' under them */
let covered = false

function tierNow(ctx: FeatureContext): Tier {
  try {
    return tierOf(ctx.hook<{ profile?: { levels?: Record<string, unknown> } } | null>('baseInfo')?.profile?.levels?.['citadel-vault'])
  } catch {
    return 1
  }
}

const plugin: FeaturePlugin & { readonly yard: TierYard | null } = {
  id: 'base-tier-upgrades',
  label: 'The yard grows with the base',

  mount(ctx) {
    // Every walkable city is met as it has been built: behind its loading page, before the walker is told what is solid and
    // before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const grown: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./yard.ts').catch((e) => void console.warn('base tier upgrades', e)) : undefined
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (a base that is visited is somebody else's: its level is not known here. Closed meanwhile: its scene is empty)
      if (whole && made && live && ctx.mode === 'city' && this.scene.children.length) {
        yard?.dispose()
        try {
          const mine: TierYard = (yard = new made.TierYard(this, tierNow(ctx), getSettings().reduceMotion, () => {
            if (yard === mine) yard = null
          }))
        } catch (e) {
          // (the base opens as it was)
          console.warn('base tier upgrades', e)
        }
      }
      return whole
    }
    proto.build = grown
    return () => {
      live = false
      if (proto.build === grown) proto.build = build
      yard?.dispose()
    }
  },

  update(ctx, dt) {
    if (!yard) return
    // back from the base's screens, where the Citadel may have grown
    const was = covered
    covered = stage2.isOpen
    if (was && !covered) yard.setTier(tierNow(ctx))
    yard.update(dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') yard?.dispose()
  },

  /** What is out now, for checks. */
  get yard() {
    return yard
  },
}

export default plugin
