// Elemental cannon volley: in City Defense ("Defend" in the walkable city) the wall cannons kick harder, flash, smoke and
// send their faction's shock front over the ground while the army stands under a defensive order. Nothing on the page, and
// nothing of the raid's rules is changed. Until the city is entered this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { Tier } from './rules.ts'
import type { CannonVolley } from './volley.ts'

type Code = typeof import('./volley.ts')

/** seconds until a load that failed is tried again */
const AGAIN = 5

export function createVolley(load: () => Promise<Code> = () => import('./volley.ts')): FeaturePlugin & { readonly now: CannonVolley | null } {
  let code: Code | null = null
  let loading = false
  let wait = 0
  let now: CannonVolley | null = null

  const end = (): void => {
    now?.dispose()
    now = null
  }
  const fetchCode = (): void => {
    loading = true
    load().then((c) => void (code = c)).catch((e) => {
      wait = AGAIN
      console.warn('elemental-cannon-volley could not be loaded; it is tried again.', e)
    }).finally(() => (loading = false))
  }

  return {
    id: 'elemental-cannon-volley',
    label: 'Elemental cannon volley',

    mount: () => end,

    onModeChange(_ctx, mode) {
      if (mode !== 'city') end()
    },

    update(ctx: FeatureContext, dt) {
      if (ctx.mode !== 'city') return
      if (!code) {
        wait -= dt
        if (!loading && wait <= 0) fetchCode()
        return
      }
      const found = ctx.hook<CityDefense | null>('cityRaid')
      const raid = found?.group.parent ? found : null
      if (raid !== (now?.raid ?? null)) {
        end()
        if (raid) {
          const { quality } = ctx.hook<{ quality: Tier }>('cityInfo')
          now = new code.CannonVolley(raid, quality)
        }
      }
      now?.update(dt)
    },

    /** The volley of the raid being fought, for checks. */
    get now() {
      return now
    },
  }
}

export default createVolley()
