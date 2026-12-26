// War standards of the player's faction in the walkable base's courtyard and at its War Gate. They grow with the base's
// tier and carry an honour for the campaign's wins. Nothing on the page. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { getSettings } from '../../game/settings.ts'
import { winsOf } from '../campaign-progression-flow/rules.ts'
import { loadProgress } from '../campaign-progression-flow/store.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { growthOf, type Growth } from './rules.ts'
import type { WarStandards } from './standards.ts'

let standards: WarStandards | null = null
/** the base's own screens lie over the city: `ctx.mode` stays 'city' under them */
let covered = false
/** Seconds until the growth is read once more; 0: not at all. A raid's win may be written down a moment after it. */
let again = 0
const LATER = 2

function growthNow(ctx: FeatureContext): Growth {
  let level: unknown
  try {
    level = ctx.hook<{ profile?: { levels?: Record<string, unknown> } } | null>('baseInfo')?.profile?.levels?.['citadel-vault']
  } catch {
    // (a starter's)
  }
  return growthOf(level, winsOf(loadProgress()))
}

const plugin: FeaturePlugin & { readonly standards: WarStandards | null } = {
  id: 'faction-war-banners',
  label: 'Faction war standards',

  mount(ctx) {
    // Every walkable city is met as it has been built: behind its loading page, before the walker is told what is solid and
    // before the shaders are compiled.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const planted: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live ? import('./standards.ts').catch((e) => void console.warn('war standards', e)) : undefined
      const [whole, made] = await Promise.all([build.call(this, rest), ready])
      // (a base that is visited is somebody else's: how far it has come is not known here. Closed meanwhile: its scene is empty)
      if (whole && made && live && ctx.mode === 'city' && this.scene.children.length) {
        standards?.dispose()
        try {
          const mine: WarStandards = (standards = new made.WarStandards(this, {
            growth: growthNow(ctx),
            calm: getSettings().reduceMotion,
            back: () => void (again = LATER),
            ended: () => { if (standards === mine) standards = null },
          }))
        } catch (e) {
          // (the base opens without them)
          console.warn('war standards', e)
        }
      }
      return whole
    }
    proto.build = planted
    return () => {
      live = false
      if (proto.build === planted) proto.build = build
      standards?.dispose()
    }
  },

  update(ctx, dt) {
    if (!standards) return
    // back from the base's screens, where the Citadel may have grown
    const was = covered
    covered = stage2.isOpen
    if (was && !covered) again = dt
    if (again > 0 && (again -= dt) <= 0) {
      again = 0
      const now = growthNow(ctx)
      const { growth } = standards
      if (now.tier !== growth.tier || now.honours !== growth.honours) standards.setGrowth(now)
    }
    standards.update(dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') standards?.dispose()
  },

  /** What stands now, for checks. */
  get standards() {
    return standards
  },
}

export default plugin
