// Night in a base siege is night: the moon is no longer lit up as a second noon. Nothing on the page, nothing to press, no
// light, shader or draw call. See README.md.
import type { FeaturePlugin } from '../types.ts'
import { Moonlight } from './moon.ts'

let light: Moonlight | null = null

const plugin: FeaturePlugin & { readonly light: Moonlight | null } = {
  id: 'siege-moonlit-night',
  label: 'Moonlit night in a siege',

  // The features that lean the light by the hour (`astra-*`) put their hooks on the field's draw as they are mounted, in the
  // order of their names: this one comes after them and so stands round them.
  mount(ctx) {
    const mine = (light = Moonlight.over(ctx.scene))
    if (!mine) console.warn('moonlit night: the field has no sun')
    return () => {
      mine?.dispose()
      if (light === mine) light = null
    }
  },

  /** For checks. */
  get light() {
    return light
  },
}

export default plugin
