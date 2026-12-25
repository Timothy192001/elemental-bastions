// Small things to do in the walkable city: a watch bell to ring, braziers to light, the faction's bird to pet and a bench
// to sit on. See README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { CityAmbience } from './city.ts'

let on: CityAmbience | null = null

const plugin: FeaturePlugin & { readonly running: CityAmbience | null } = {
  id: 'city-ambient-interactables',
  label: 'City touches',

  mount(ctx) {
    const mine = (on = new CityAmbience({ here: () => ctx.mode === 'city', reduceMotion: () => getSettings().reduceMotion }))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  onModeChange(_ctx, mode) {
    // (the base's own screens lie over the city, which is still there under them)
    if (mode !== 'city' && mode !== 'base') on?.leave()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
