// Siege champions: in City Defense ("Defend" in the walkable city) an armoured champion of the attackers' faction leads each
// wave between the first and the last, with slams told on the ground, a health bar over its head and a bounty of Coins.
// The raid is found through the hook `cityRaid`; until there is one, this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import type { SiegeChampions } from './works.ts'

let mounted: object | null = null
let Works: typeof SiegeChampions | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let now: SiegeChampions | null = null
/** a raid they could not join: left alone, not tried again each frame */
let given: CityDefense | null = null

function end(): void {
  now?.dispose()
  now = null
}

/** What runs now, for scripts. */
export const running = (): SiegeChampions | null => now

function fetchCode(): void {
  loading = true
  const mine = mounted
  import('./works.ts').then((m) => {
    if (mounted === mine) Works = m.SiegeChampions
  }).catch((e) => {
    wait = 5
    console.warn('siege-champion-bosses could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin = {
  id: 'siege-champion-bosses',
  label: 'Siege champion bosses',

  mount() {
    mounted = {}
    return () => {
      end()
      mounted = given = Works = null
    }
  },

  update(ctx, dt) {
    const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
    if (now && now.defense !== raid) end()
    if (!raid?.group.parent || now || raid === given) return
    if (!Works) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    try {
      now = new Works(raid, () => getSettings().reduceMotion)
    } catch (e) {
      given = raid
      console.warn('siege-champion-bosses is off for this raid.', e)
    }
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },
}

export default plugin
