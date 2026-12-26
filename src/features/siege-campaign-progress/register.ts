// Siege campaign at the War Gate: Attack marches on the bastions of Tide, Stone, Flame and Gale, one after the other and each
// harder than the last, with a badge for every one taken. This file is all that runs until the player is in the base. README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { GateCampaign } from './live.ts'

type Live = Pick<GateCampaign, 'key' | 'update' | 'moved' | 'dispose'>

export function createSiegeCampaign(load: (ctx: FeatureContext) => Promise<Live> = (ctx) => import('./live.ts').then((m) => new m.GateCampaign(ctx))): FeaturePlugin {
  let live: Live | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null
  let asked = false

  /** On the window from the start, so before the gate's own. */
  const key = (e: KeyboardEvent): void => live?.key(e)

  return {
    id: 'siege-campaign-progress',
    label: 'Siege campaign at the War Gate',

    mount() {
      // (one at a time: two would each march, and each be paid)
      live?.dispose()
      live = null
      mounted = {}
      asked = false
      window.addEventListener('keydown', key, true)
      const own = mounted
      return () => {
        if (mounted !== own) return
        mounted = null
        window.removeEventListener('keydown', key, true)
        live?.dispose()
        live = null
      }
    },

    onModeChange(ctx, mode) {
      live?.moved(mode)
      if (asked || (mode !== 'city' && mode !== 'base')) return
      asked = true
      const mine = mounted
      load(ctx).then((l) => {
        if (mounted === mine && mine) live = l
        else l.dispose()
      }).catch((e) => {
        if (mounted === mine) asked = false // (an old mount's load says nothing about this one's)
        console.warn('siege-campaign-progress could not be loaded: the War Gate is as before.', e)
      })
    },

    update() {
      live?.update()
    },
  }
}

export default createSiegeCampaign()
