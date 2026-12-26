// Campaign progression: duels and sieges won against Tide, Stone, Flame and Gale raise the campaign's rank, and with it the
// base's tier, the army cap and which rival citadels can be besieged. Nothing stays on the HUD. See README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { CampaignRanks } from './live.ts'

type Live = Pick<typeof import('./live.ts'), 'CampaignRanks'>

/** `load`: where the running part comes from (the tests bring their own). */
export function createCampaignProgression(load: () => Promise<Live> = () => import('./live.ts')): FeaturePlugin & { readonly live: CampaignRanks | null } {
  let live: CampaignRanks | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null

  return {
    id: 'campaign-progression-flow',
    label: 'Campaign progression',

    mount(ctx: FeatureContext) {
      // (one at a time: two would each count a victory, and the second would take the lowered star count for the map's own)
      live?.dispose()
      live = null
      const mine = (mounted = {})
      load().then((m) => {
        if (mounted !== mine) return
        live = new m.CampaignRanks()
        live.onMode(ctx.mode)
      }).catch((e) => console.error('campaign progression', e))
      return () => {
        if (mounted !== mine) return
        mounted = null
        live?.dispose()
        live = null
      }
    },

    update(ctx, dt) {
      live?.update(ctx, dt)
    },

    onModeChange(_ctx, mode) {
      live?.onMode(mode)
    },

    /** The running part, for checks. */
    get live() {
      return live
    },
  }
}

export default createCampaignProgression()
