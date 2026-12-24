// Campaign Flow: the plan's siege engines at work in a campaign siege, and the way home to the city after it. See
// README.md. This file loads nothing by itself: the rest comes in when it is mounted.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { CampaignFlow } from './live.ts'

type Live = Pick<typeof import('./live.ts'), 'startCampaignFlow'>

/** `load`: where the running part comes from (the tests bring their own). */
export function createCampaignFlow(load: () => Promise<Live> = () => import('./live.ts')): FeaturePlugin & { readonly live: CampaignFlow | null } {
  let live: CampaignFlow | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null

  return {
    id: 'campaign-flow',
    label: 'Campaign Flow',

    mount(ctx: FeatureContext) {
      live?.dispose()
      live = null
      const mine = (mounted = {})
      load().then((m) => {
        if (mounted === mine) live = m.startCampaignFlow(ctx)
      }).catch((e) => console.error('campaign flow', e))
      return () => {
        if (mounted !== mine) return
        mounted = null
        live?.dispose()
        live = null
      }
    },

    update(_ctx, dt) {
      live?.update(dt)
    },

    /** The running part, for checks. */
    get live() {
      return live
    },
  }
}

export default createCampaignFlow()
