// Outer-gate defense traps: the city's own faction lays ember trenches, frost spikes, earth caltrops or updraft snares on
// the approach lanes far out before the War Gate, in City Defense ("Defend" in the walkable city). Two stand from the start,
// the others are built by standing on their marked ground between two waves: nothing is added to the page. The raid is found
// through the hook `cityRaid`; until there is one, this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { LaneWorks } from './works.ts'

let mounted: object | null = null
let Works: typeof LaneWorks | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let now: LaneWorks | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function end(): void {
  now?.dispose()
  now = null
}

const raidOf = (ctx: FeatureContext): CityDefense | null => (ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null)

function fetchCode(): void {
  loading = true
  const mine = mounted
  import('./works.ts').then((m) => {
    if (mounted === mine) Works = m.LaneWorks
  }).catch((e) => {
    wait = 5
    console.warn('buildable-defense-traps could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin = {
  id: 'buildable-defense-traps',
  label: 'Buildable defense traps',

  mount() {
    mounted = {}
    return () => {
      end()
      mounted = given = Works = null
    }
  },

  update(ctx, dt) {
    const raid = raidOf(ctx)
    if (now && now.defense !== raid) end()
    if (!raid?.group.parent || now || raid === given) return
    if (!Works) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    try {
      now = new Works(raid)
    } catch (e) {
      given = raid
      console.warn('buildable-defense-traps is off for this raid.', e)
    }
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },
}

export default plugin
