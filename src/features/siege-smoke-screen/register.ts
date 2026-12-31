// Smoke Screen: an order of an attack at the War Gate. A bank of smoke round the foremost squad on a road, in which nobody can
// aim: not the turrets, not the men on the wall, and not the player's own archers. No button is added to the screen: it is in
// the Orders tray, behind More. README.md.
import { joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Bank } from './bank.ts'
import { SCREEN } from './rules.ts'
import { SmokeScreen } from './siege.ts'
import { CSS, SmokeTile } from './tile.ts'

type Tier = 'low' | 'medium' | 'high'

let game: FeatureContext | null = null
let tile: SmokeTile | null = null
let tier: Tier = 'low'
/** the siege has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tile?.dispose()
  tile = null
  seen = false
}

/** Only the player's own attack. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'attacker') return null
  const mine = new SmokeScreen(m)
  const ctx = game
  if (!ctx) return mine
  tile = new SmokeTile(mine)
  // (the bank goes by the siege's own clock, as what it does: it stands still with a paused game)
  const smoke = new Bank()
  return {
    figures: mine.figures,
    step(dt) {
      mine.step(dt)
      if (mine.road) smoke.update(dt, mine, tier, heightAt, ctx.camera.position)
    },
    info: () => ({ ...mine.info(), cards: smoke.made }),
  }
}

/** On the window from the start, so before the siege's own. Only while the tray is open. */
const key = (e: KeyboardEvent): void => {
  if (e.code !== SCREEN.key || !tile?.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  tile.press()
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-smoke-screen',
  label: 'Smoke screen for an attack',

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
    if (!tile || ctx.mode !== 'siege') return
    if (!seen) {
      seen = true
      tier = ctx.hook<{ tier: Tier }>('perfInfo').tier
    }
    tile.update(dt)
  },
}

export default plugin
