// Siege traps: oil troughs, snare runes, spike barricades and gust vents laid on the road before the War Gate, bought with
// Coins between the waves of City Defense ("Defend" in the walkable city). The raid is found through the hook `cityRaid`;
// until there is one, this file is all that is loaded. See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { SiegeTraps } from './works.ts'

let mounted: object | null = null
let Works: typeof SiegeTraps | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let now: SiegeTraps | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function end(): void {
  now?.dispose()
  now = null
}

/** What runs now, for scripts. */
export const running = (): SiegeTraps | null => now

/** On the window from the start, so before the city's own. */
const key = (e: KeyboardEvent): void => {
  if (e.ctrlKey || e.metaKey || e.altKey || !now?.panel || (e.target instanceof Element && e.target.matches('input, textarea, select'))) return
  const { open } = now.panel
  if (!now.panel.key(e)) return
  // (Tab, Enter and Space are for the page's own buttons)
  if (!open || !['Tab', 'Enter', 'Space', 'NumpadEnter'].includes(e.code)) e.preventDefault()
  e.stopImmediatePropagation()
}

const raidOf = (ctx: FeatureContext): CityDefense | null => (ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null)

function fetchCode(): void {
  loading = true
  const mine = mounted
  import('./works.ts').then((m) => {
    if (mounted === mine) Works = m.SiegeTraps
  }).catch((e) => {
    wait = 5
    console.warn('siege-tower-traps could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin = {
  id: 'siege-tower-traps',
  label: 'Siege tower traps',

  mount() {
    mounted = {}
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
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
      console.warn('siege-tower-traps is off for this raid.', e)
    }
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') end()
  },
}

export default plugin
