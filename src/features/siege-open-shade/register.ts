// The shade inside a siege's walls can be seen into: whoever defends stands in it. Nothing on the page, nothing to press, no
// light, shader or draw call. See README.md.
import type { FeaturePlugin } from '../types.ts'
import { OpenShade } from './shade.ts'

/** what is read of a siege's match */
interface Siege { readonly o: { readonly player?: string | null } }

let shade: OpenShade | null = null

const plugin: FeaturePlugin & { readonly shade: OpenShade | null } = {
  id: 'siege-open-shade',
  label: 'Shade you can see into in a siege',
  mount(ctx) {
    const mine = (shade = OpenShade.over(ctx.scene))
    if (!mine) console.warn('open shade: the field has no sun or sky light')
    return () => {
      mine?.dispose()
      if (shade === mine) shade = null
    }
  },
  // (who attacks stands in the sun, where more light would only glare)
  update(ctx) {
    if (shade) shade.on = ctx.mode === 'siege' && ctx.hook<Siege | null>('siegeMatch')?.o.player === 'defender'
  },
  /** For checks. */
  get shade() {
    return shade
  },
}

export default plugin
