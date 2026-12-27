// OV-74, the siege campaign's map: opened from the War Gate itself, and again after each siege at the stage that comes
// next. This file is all that runs until the player is in the base or in a siege. README.md.
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { CampaignDoors } from './live.ts'

type Live = Pick<CampaignDoors, 'key' | 'update' | 'moved' | 'dispose'>

/** `load`: where the running part comes from (the tests bring their own). */
export function createCampaignMapDoors(load: (ctx: FeatureContext) => Promise<Live> = (ctx) => import('./live.ts').then((m) => new m.CampaignDoors(ctx))): FeaturePlugin {
  let live: Live | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null
  let asked = false

  /** On the window from the start, so before the gate's own. */
  const key = (e: KeyboardEvent): void => {
    if (!live?.key(e)) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  return {
    id: 'ov74-siege-campaign-map',
    label: 'Siege campaign map',
    // ('menu': the way home from a siege leads through it)
    modes: ['menu', 'city', 'base', 'siege'],

    mount() {
      live?.dispose()
      live = null
      asked = false
      const mine = (mounted = {})
      window.addEventListener('keydown', key, true)
      return () => {
        if (mounted !== mine) return
        mounted = null
        window.removeEventListener('keydown', key, true)
        live?.dispose()
        live = null
      }
    },

    onModeChange(ctx, mode) {
      live?.moved(mode)
      if (asked || !mounted || (mode !== 'city' && mode !== 'base' && mode !== 'siege')) return
      asked = true
      const mine = mounted
      load(ctx).then((l) => {
        if (mounted === mine) live = l
        else l.dispose()
      }).catch((e) => {
        if (mounted === mine) asked = false
        console.warn('ov74-siege-campaign-map could not be loaded: the campaign map stays among the Stations.', e)
      })
    },

    update(_ctx, dt) {
      live?.update(dt)
    },
  }
}

export default createCampaignMapDoors()
