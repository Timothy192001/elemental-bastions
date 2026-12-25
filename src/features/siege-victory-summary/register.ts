// Siege victory summary: the scorecard after a raid on the walkable city ("Defend"), held or lost: its waves, cannon kills,
// the walls, the best squad, and the Coins it paid. The raid is found through the hook `cityRaid`; until the city is
// entered this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { RaidSummary } from './summary.ts'

let mounted: object | null = null
let code: typeof import('./summary.ts') | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let raid: CityDefense | null = null
let summary: RaidSummary | null = null

function leave(): void {
  const was = summary
  summary = raid = null
  was?.dispose()
}

function fetchCode(): void {
  loading = true
  const mine = mounted
  import('./summary.ts').then((m) => {
    if (mounted === mine) code = m
  }).catch((e) => {
    wait = 5
    console.warn('siege-victory-summary could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

/** The raid that is being kept score of, for scripts. */
export const running = (): RaidSummary | null => summary

const plugin: FeaturePlugin = {
  id: 'siege-victory-summary',
  label: 'Siege victory summary',

  mount() {
    mounted = {}
    return () => {
      leave()
      mounted = code = null
    }
  },

  update(ctx: FeatureContext, dt) {
    if (ctx.mode !== 'city') return
    if (!code) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    const now = ctx.hook<CityDefense | null>('cityRaid')
    if (now !== raid) {
      leave()
      raid = now
      // (one that is over already was not seen: its own card stands)
      if (now && !now.raid.over) summary = new code.RaidSummary(now)
    }
    summary?.update()
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') leave()
  },
}

export default plugin
