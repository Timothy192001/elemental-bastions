import { controlsIn } from '../mobile-combat-touch-polish/register.ts'
import { FIGHT, Touches } from '../mobile-combat-touch-polish/touches.ts'
import type { FeaturePlugin } from '../types.ts'

// These matches use the same five move buttons as Duel. Without a pointer
// owner, a second finger restarts the charge and either lift can fire it.
const matches = ['conquest', 'stand', 'assault', 'depth']
// Punch accepts each tap, but a charge continues until the last thumb
// lifts. Jump already handles overlapping touches in jump-touch-handoff.
const moves = { charge: FIGHT.charge, hold: '#btn-attack' }
let touches: Touches | null = null

const plugin: FeaturePlugin = {
  id: 'charge-owner',
  label: 'Keep charged moves and held punches steady across touches',

  mount() {
    if (typeof window === 'undefined') return
    const tracker = new Touches(window)
    touches = tracker
    const release = () => tracker.releaseAll()
    const hidden = () => {
      if (document.hidden) release()
    }
    window.addEventListener('blur', release)
    window.addEventListener('pagehide', release)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('blur', release)
      window.removeEventListener('pagehide', release)
      document.removeEventListener('visibilitychange', hidden)
      tracker.watch(null)
      touches = null
    }
  },

  onModeChange(_ctx, mode) {
    // Drop captures even on a direct switch between two of these matches.
    // Never install two trackers if the shared controls expand to this mode.
    touches?.watch(null)
    if (matches.includes(mode) && !controlsIn(mode)) touches?.watch(moves)
  },
}

export default plugin
