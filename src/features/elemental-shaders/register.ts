// Elemental Shaders: the Astra shader pack (src/vfx/astra-shaders) in the running game. One pack at a time, made for what
// is on the screen (a one-on-one match, or the walkable city with its raid) and disposed of when that is over. See README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityShow, placeOf } from './city.ts'
import { DuelShow, duelOn } from './duel.ts'
import { QualityKeeper } from './quality.ts'
import { SceneWatch } from './scene-watch.ts'

/** Seconds between two questions after the game's own quality. */
const TIER = 2

let show: DuelShow | CityShow | null = null
let keeper: QualityKeeper | null = null
let asked = 0
let live = false
const watch = new SceneWatch()

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** The quality the game draws this screen with. */
function tierOf(ctx: FeatureContext): string {
  // (the city has no governor of its own to ask: it goes by the setting)
  if (ctx.mode === 'city' || ctx.mode === 'visit') return getSettings().quality
  return ctx.hook<{ tier: string }>('perfInfo').tier
}

function end(): void {
  show?.dispose()
  show = null
  keeper = null
  watch.reset()
}

function begin(ctx: FeatureContext): void {
  const { mode } = ctx
  if (mode === 'city' || mode === 'visit') {
    if (!watch.found) return watch.start()
    const place = placeOf(ctx)
    if (!place) return
    keeper = new QualityKeeper(phone(), tierOf(ctx))
    show = new CityShow(ctx, watch.found, place, keeper.quality, !keeper.fixed, getSettings().reduceMotion)
  } else {
    if (!duelOn(ctx)) return
    const k = new QualityKeeper(phone(), tierOf(ctx))
    show = DuelShow.find(ctx, k.quality, !k.fixed)
    if (show) keeper = k
  }
  asked = TIER
}

const plugin: FeaturePlugin & { readonly show: DuelShow | CityShow | null; readonly watching: boolean } = {
  id: 'elemental-shaders',
  label: 'Elemental Shaders',

  mount() {
    end()
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!show) begin(ctx)
    if (!show || !keeper) return
    if ((asked -= dt) <= 0) {
      asked = TIER
      keeper.tier(tierOf(ctx))
    }
    if (keeper.frame(dt)) show.stage.setQuality(keeper.quality)
    if (!show.update(dt)) end()
  },

  onModeChange() {
    end()
  },

  /** What is shown now, for checks. */
  get show() {
    return show
  },
  get watching() {
    return watch.listening
  },
}

export default plugin
