// Props for the walkable city: banners, braziers, crest shields and statues on six fixed pads, chosen with Decorate and
// kept with the base they belong to. See README.md. The running part comes in by itself.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Decorating } from './live.ts'

let live: Decorating | null = null

const plugin: FeaturePlugin = {
  id: 'base-customization-props',
  label: 'City Decorations',

  mount(ctx: FeatureContext) {
    let mounted = true
    // (here and not in live.ts: the city listens on the window too, and Escape would leave it if it had been there first)
    const key = (e: KeyboardEvent): void => live?.key(e)
    addEventListener('keydown', key, true)
    import('./live.ts').then((m) => {
      if (mounted) live = m.startDecorating(ctx)
    }).catch((e) => console.error('City decorations could not be loaded:', e))
    return () => {
      mounted = false
      removeEventListener('keydown', key, true)
      live?.dispose()
      live = null
    }
  },

  update(_ctx, dt) {
    live?.update(dt)
  },

  onModeChange() {
    live?.modeChanged()
  },
}

export default plugin

/** What stands in the city now, for checks (lab/check.cjs). */
export const decorInfo = (): ReturnType<Decorating['info']> => live?.info() ?? null
