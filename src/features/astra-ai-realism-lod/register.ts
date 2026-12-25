import type { FeaturePlugin } from '../types.ts'
import { Finishes } from './finish.ts'
import { match } from './match.ts'

const plugin: FeaturePlugin = {
  id: 'astra-ai-realism-lod',
  label: 'AI character detail',
  mount(ctx) {
    const finish = new Finishes()
    const remove = match(ctx.scene, finish)
    let live = true
    let leave: (() => void) | undefined
    import('./city.ts').then(({ city }) => {
      if (live) leave = city(finish)
    }).catch(e => console.warn('City character detail unavailable', e))
    return () => {
      live = false
      leave?.()
      remove()
      finish.dispose()
    }
  },
}
export default plugin
