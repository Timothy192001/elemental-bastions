// The hero's realism for the people the computer plays: duel foes and captains near you, and the soldiers on both sides of
// the city's walls. Nothing on the page, nothing to press. See README.md. The running part comes in by itself.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Realism } from './live.ts'

let live: Realism | null = null

const plugin: FeaturePlugin = {
  id: 'realistic-ai-characters',
  label: 'Realistic AI characters',

  mount(ctx: FeatureContext) {
    let mounted = true
    import('./live.ts').then((m) => {
      if (mounted) live = m.startRealism(ctx)
    }).catch((e) => console.error('Realistic AI characters could not be loaded:', e))
    return () => {
      mounted = false
      live?.dispose()
      live = null
    }
  },

  update(_ctx, dt) {
    live?.update(dt)
  },

  onModeChange(_ctx, mode) {
    live?.modeChanged(mode)
  },
}

export default plugin

/** Who has what now, for checks (lab/check.cjs). */
export const realismInfo = (): ReturnType<Realism['info']> | null => live?.info() ?? null
