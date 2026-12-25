// Siege tactics and cannon flow: the army answers Charge and Hold & Fire at once, and the cards that are there show how
// the waves and both armies stand. It adds no button. The raid is found through the hook `cityRaid`, the base siege
// through `siegeMatch`; until there is one, this file is all that is loaded.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Fight } from './flow.ts'

type Code = Pick<typeof import('./flow.ts'), 'openRaid' | 'openSiege'>

export function createSiegeFlow(load: () => Promise<Code> = () => import('./flow.ts')): FeaturePlugin {
  let mounted: object | null = null
  let code: Code | null = null
  let loading = false
  /** seconds until a load that failed is tried again */
  let wait = 0
  let of: object | null = null
  let fight: Fight | null = null

  const leave = (): void => {
    const was = fight
    fight = of = null
    was?.dispose()
  }

  const fetchCode = (): void => {
    loading = true
    const mine = mounted
    load().then((c) => {
      if (mounted === mine) code = c
    }).catch((e) => {
      wait = 5
      console.warn('siege-tactics-cannon-flow could not be loaded; it is tried again.', e)
    }).finally(() => (loading = false))
  }

  const find = (ctx: FeatureContext): CityDefense | SiegeMatch | null => {
    if (ctx.mode === 'siege') return ctx.phase === 'menu' ? null : ctx.hook<SiegeMatch | null>('siegeMatch')
    // (a base screen may lie over the raid for a while: it is still the same one)
    const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
    return raid?.group.parent ? raid : null
  }

  return {
    id: 'siege-tactics-cannon-flow',
    label: 'Siege tactics and cannon flow',

    mount() {
      mounted = {}
      return () => {
        leave()
        mounted = code = null
      }
    },

    update(ctx, dt) {
      const now = find(ctx)
      if (of && now !== of) leave()
      if (!now) return
      if (!code) {
        wait -= dt
        if (!loading && wait <= 0) fetchCode()
        return
      }
      if (!of) {
        fight = ctx.mode === 'siege' ? code.openSiege(now as SiegeMatch) : code.openRaid(now as CityDefense)
        if (!fight) return
        of = now
      }
      fight?.update(dt)
    },
  }
}

export default createSiegeFlow()
