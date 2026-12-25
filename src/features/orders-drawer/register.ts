// One Orders button in Attack and Defend: a small drawer with the army's orders in place of every order, gate and trap
// button there was, and fewer buttons on a phone's fights and base. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { overRaid, overSiege, type Laid } from './fronts.ts'
import { CSS } from './styles.ts'

let on: Laid | null = null
let ctxNow: FeatureContext | null = null

function leave(): void {
  const was = on
  on = null
  was?.dispose()
}

function battle(ctx: FeatureContext): object | null {
  if (ctx.mode === 'siege') return ctx.phase === 'menu' ? null : ctx.hook<SiegeMatch | null>('siegeMatch')
  // (a base screen may lie over the raid for a while: it is still the same one)
  const raid = ctx.mode === 'city' || ctx.mode === 'base' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

/** On the window from the start, so before the older bars' own keys. */
const key = (e: KeyboardEvent): void => {
  if (!on || e.ctrlKey || e.metaKey || e.altKey || ctxNow?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  if (e.repeat ? !on.drawer.isOpen : !on.key(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

/** How to play, in the pause menu while its round button is out of sight. */
function helpInPause(): (() => void) | null {
  const actions = document.querySelector('#ebf-pause .ebf-actions')
  if (!actions) return null
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'ebod-help'
  b.textContent = 'How to play'
  b.addEventListener('click', () => document.getElementById('ebt-help')?.click())
  actions.querySelector('[data-pause=settings]')?.after(b)
  return () => b.remove()
}

const plugin: FeaturePlugin = {
  id: 'orders-drawer',
  label: 'Orders drawer',

  mount(ctx) {
    ctxNow = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const unhelp = helpInPause()
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      leave()
      unhelp?.()
      style.remove()
      ctxNow = null
    }
  },

  update(ctx, dt) {
    const now = battle(ctx)
    if (on && on.of !== now) leave()
    if (now && !on) on = ctx.mode === 'siege' ? overSiege(now as SiegeMatch) : overRaid(now as CityDefense)
    on?.update(dt)
  },
}

export default plugin
