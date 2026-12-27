// OV-81, the daily bounties at the War Gate: today's three, how far each one is and what they pay, opened from the gate's
// own dialogs and from the campaign map. This file is all that runs until the player is in the base. README.md.
import { KeyGate } from '../city-stations/key-gate.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { GateBounties } from './live.ts'

type Live = Pick<GateBounties, 'key' | 'update' | 'moved' | 'dispose'>

/** `load`: where the running part comes from (the tests bring their own). */
export function createGateBounties(load: (keys: KeyGate) => Promise<Live> = (keys) => import('./live.ts').then((m) => new m.GateBounties(keys))): FeaturePlugin {
  let live: Live | null = null
  let keys: KeyGate | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null
  let asked = false

  const leave = (): void => {
    mounted = null
    live?.dispose()
    live = null
    keys?.dispose()
    keys = null
    asked = false
  }

  return {
    id: 'ov81-daily-siege-bounty-board',
    label: 'Daily siege bounties',
    modes: ['city', 'base'],

    mount() {
      leave()
      const mine = (mounted = {})
      // (on the window before the gate, the map and the city, which all keep the keys to themselves)
      keys = new KeyGate([window, document], (e) => !!live?.key(e))
      return () => {
        if (mounted === mine) leave()
      }
    },

    onModeChange(_ctx: FeatureContext, mode) {
      live?.moved()
      if (asked || !keys || (mode !== 'city' && mode !== 'base')) return
      asked = true
      const mine = mounted
      load(keys).then((l) => {
        if (mounted === mine) live = l
        else l.dispose()
      }).catch((e) => {
        if (mounted === mine) asked = false
        console.warn('ov81-daily-siege-bounty-board could not be loaded: the bounties stay among the Stations.', e)
      })
    },

    update(_ctx, dt) {
      live?.update(dt)
    },
  }
}

export default createGateBounties()
