// A clean screen for Attack, Defend and the base: the Orders tray shows the orders and nothing else, and the base screen
// has one Menu in place of a row of buttons. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BaseMenu } from './base-menu.ts'
import { HUD } from './rules.ts'
import { CSS } from './styles.ts'
import { Tray } from './tray.ts'

let game: FeatureContext | null = null
let tray: Tray | null = null
let menu: BaseMenu | null = null
let wait = 0

/** The tray of the battle on the screen, laid anew with each one. */
function lay(ctx: FeatureContext): void {
  if (tray && !tray.root.isConnected) {
    tray.dispose()
    tray = null
  }
  const { mode } = ctx
  if (!tray && (mode === 'siege' || mode === 'city')) {
    const root = document.querySelector<HTMLElement>(mode === 'siege' ? '.ebod-siege' : '.ebod-raid')
    const match = root && mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
    if (root) tray = new Tray(root, match?.o.player === 'attacker' ? match : null)
  }
  if (!menu && mode === 'base') menu = BaseMenu.on(document.querySelector<HTMLElement>('.ebst-root'))
}

/** Settings, a building, the stall: something lies over the battle and has the keys. */
function covered(): boolean {
  for (const e of document.querySelectorAll('[aria-modal=true]:not([hidden],.ebct-root)')) if (e.checkVisibility()) return true
  return false
}

/** On the window from the start, so before the tray's, the horn's and the base's own. */
const key = (e: KeyboardEvent): void => {
  if ((!tray && !menu) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  // (the base screen is a dialog itself, and nothing else is over it while its menu is open)
  if (!menu?.key(e.code)) {
    if (!tray?.isOpen || covered() || !tray.key(e.code)) return
  }
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'clean-hud-orders',
  label: 'Clean HUD and orders',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      tray?.dispose()
      menu?.dispose()
      style.remove()
      game = tray = menu = null
    }
  },

  onModeChange() {
    wait = 0
    menu?.toggle(false)
  },

  update(ctx, dt) {
    // (the page is searched a few times a second, not every frame)
    if ((wait -= dt) <= 0) {
      wait = HUD.every
      lay(ctx)
    }
    tray?.update(dt)
  },
}

export default plugin
