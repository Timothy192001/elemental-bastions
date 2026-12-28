// Battle plans: three more orders in the Orders tray of an attack, in which the squads work together: a pincer from both
// sides at one moment, a feint that draws the guns and the garrison's army off the main blow, a march behind shields that
// ends in a storm. No button is added to the screen: they are behind the tray's More. README.md.
import { joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BattlePlans } from './siege.ts'
import { CSS, PlanTiles } from './tiles.ts'

let game: FeatureContext | null = null
let tiles: PlanTiles | null = null
/** the siege the tiles belong to has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tiles?.dispose()
  tiles = null
  seen = false
}

/** Only the player's own attack. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'attacker') return null
  const plans = new BattlePlans(m)
  if (game) tiles = new PlanTiles(plans)
  return plans
}

/** On the window from the start, so before the siege's own. Only while the tray is open. */
const key = (e: KeyboardEvent): void => {
  if (!tiles?.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility() || !tiles.key(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-battle-plans',
  label: 'Battle plans for an attack',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    const stay = joinSieges(muster)
    return () => {
      stay()
      leave()
      window.removeEventListener('keydown', key, true)
      style.remove()
      game = null
    }
  },

  onModeChange(_ctx, mode) {
    // (a siege that was left is not kept in memory)
    if (seen && mode !== 'siege') leave()
  },

  update(ctx, dt) {
    if (!tiles || ctx.mode !== 'siege') return
    seen = true
    tiles.update(dt)
  },
}

export default plugin
