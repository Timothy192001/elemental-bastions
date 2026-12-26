// Gate defense traps: a frost snare, stone spikes, a flame oil trench and a gale push-ward, laid on the road before the War
// Gate from the Orders drawer while a base is defended ("Defend" in the walkable city). The raid is found through the hook
// `cityRaid`; until there is one, this file is all that is loaded. Nothing of it is on the screen while the drawer is shut.
// See README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { GateWorks } from './works.ts'

let mounted: object | null = null
let Works: typeof GateWorks | null = null
let loading = false
/** seconds until a load that failed is tried again */
let wait = 0
let now: GateWorks | null = null
/** a raid it could not be laid over: left alone, not tried again each frame */
let given: CityDefense | null = null

function end(): void {
  now?.dispose()
  now = null
}

/** On the window from the start, so before the city's own. */
const key = (e: KeyboardEvent): void => {
  if (!now || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  // (only while the drawer's button is there to be seen: no panel or base screen lies over the raid)
  if (!document.querySelector('.ebod-raid:not([hidden])') || document.querySelector('.ebst-root:not([hidden])')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  if (!now.key(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

/** (a base screen may lie over the raid for a while: it is still the same one) */
const raidOf = (ctx: FeatureContext): CityDefense | null =>
  ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null

function fetchCode(): void {
  loading = true
  const mine = mounted
  import('./works.ts').then((m) => {
    if (mounted === mine) Works = m.GateWorks
  }).catch((e) => {
    wait = 5
    console.warn('gate-defense-traps could not be loaded; it is tried again.', e)
  }).finally(() => (loading = false))
}

const plugin: FeaturePlugin = {
  id: 'gate-defense-traps',
  label: 'Gate defense traps',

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
    if (now) return now.row?.update(dt)
    if (!raid?.group.parent || raid === given) return
    if (!Works) {
      wait -= dt
      if (!loading && wait <= 0) fetchCode()
      return
    }
    try {
      now = new Works(raid)
    } catch (e) {
      given = raid
      console.warn('gate-defense-traps is off for this raid.', e)
    }
  },
}

export default plugin
