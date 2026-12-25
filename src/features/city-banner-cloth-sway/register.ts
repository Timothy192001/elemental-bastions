// Banners, gate pennants and wall tapestries of woven cloth that ripple in the wind, all over the walkable city and on
// visits. No controls: nothing is added to the screen.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { CALM } from './looks.ts'
import { LOOP } from './sway.ts'

/** The wind's clock, which every city's cloth reads. */
const time = { value: 0 }
let pace = 1

const plugin: FeaturePlugin = {
  id: 'city-banner-cloth-sway',
  label: 'City banner cloth',
  mount() {
    // While the city is built, behind its own loading page: the shaders are compiled right after that, once.
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    const hung = new Set<() => void>()
    const dressed: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = live
        ? import('./city.ts').then((m) => m.prepareCloth(this, time)).catch((e) => void console.warn('banner cloth unavailable', e))
        : undefined
      const [whole, hang] = await Promise.all([build.call(this, rest), ready])
      if (whole && hang && live) {
        pace = getSettings().reduceMotion ? CALM : 1
        for (const off of hung) off()
        hung.clear()
        hung.add(hang())
      }
      return whole
    }
    proto.build = dressed
    return () => {
      live = false
      if (proto.build === dressed) proto.build = build
      for (const off of hung) off()
      hung.clear()
    }
  },
  update(ctx, dt) {
    if (ctx.mode === 'city' || ctx.mode === 'visit') time.value = (time.value + dt * pace) % LOOP
  },
}

export default plugin
