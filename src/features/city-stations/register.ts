// The city's stations as one plugin: Blacksmith, Wardrobe, Marketplace, Bounty Board, Training Drills, War Room, Saved
// Bases, Siege Campaign, Attack Planning, Settings and the Guided Tour. See README.md. This file loads nothing by itself:
// the rest comes in when it is mounted.
import type { Stations, StationsContext } from './live.ts'

export interface FeaturePlugin {
  id: string
  label: string
  mount?: (ctx: any) => void | (() => void)
  update?: (ctx: any, dt: number) => void
  onModeChange?: (ctx: any, mode: string) => void
}

type Live = Pick<typeof import('./live.ts'), 'startStations'>

/** `load`: where the running part comes from (the tests bring their own). */
export function createCityStations(load: () => Promise<Live> = () => import('./live.ts')): FeaturePlugin & { readonly live: Stations | null } {
  let live: Stations | null = null
  /** The mount that is on; a load that comes back to another one is dropped. */
  let mounted: object | null = null
  /** The newest context: hosts may make one a frame. */
  let context: StationsContext = {}
  const take = (ctx: unknown): void => {
    if (typeof ctx === 'object' && ctx !== null) context = ctx as StationsContext
  }
  let unmount: (() => void) | null = null

  return {
    id: 'city-stations',
    label: 'City Stations',

    mount(ctx) {
      take(ctx)
      if (unmount) return unmount // (twice is once)
      const mine = (mounted = {})
      load().then((m) => {
        if (mounted === mine) live = m.startStations(() => context)
      }).catch((e) => console.error('city stations', e))
      return (unmount = () => {
        if (mounted !== mine) return
        mounted = unmount = null
        live?.dispose()
        live = null
        context = {}
      })
    },

    update(ctx, dt) {
      take(ctx)
      live?.update(dt)
    },

    onModeChange(ctx) {
      take(ctx)
      live?.close()
    },

    /** The running part, for checks. */
    get live() {
      return live
    },
  }
}

const plugin = createCityStations()
export default plugin
