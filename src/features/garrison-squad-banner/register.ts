// Garrison squads: a banner, a shield and trim colours for each of the three squads that hold the player's city, opened by
// victories and kept with the base they belong to. See README.md. The running part comes in by itself.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Squads } from './live.ts'

let live: Squads | null = null

const plugin: FeaturePlugin = {
  id: 'garrison-squad-banner',
  label: 'Garrison Squads',

  mount(ctx: FeatureContext) {
    let mounted = true
    // (here and not in live.ts: the city listens on the window too, and Escape would leave it if it had been there first)
    const key = (e: KeyboardEvent): void => live?.key(e)
    addEventListener('keydown', key, true)
    import('./live.ts').then((m) => {
      if (mounted) live = m.startSquads(ctx)
    }).catch((e) => console.error('Garrison squads could not be loaded:', e))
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

/** What the squads wear and what is drawn of it now, for checks (lab/check.cjs). */
export const squadInfo = (): ReturnType<Squads['info']> => live?.info() ?? null
