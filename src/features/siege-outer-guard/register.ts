// Outer guard: when the player's own base is besieged at the War Gate, part of their army stands on the roads outside the wall,
// and the enemy marches with more squads in reserve. Three orders for it lie in the Orders tray, behind its More: hold the
// roads, a sortie, fall back under the turrets. No button is added to the screen. README.md.
import { Stage3, joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { OuterGuard } from './siege.ts'
import { CSS, GuardTiles } from './tiles.ts'

let game: FeatureContext | null = null
let guard: OuterGuard | null = null
let tiles: GuardTiles | null = null
/** the siege the tiles belong to has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tiles?.dispose()
  tiles = guard = null
  seen = false
}

/** Only a base the player defends themselves. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'defender') return null
  const mine = (guard = new OuterGuard(m))
  if (game) tiles = new GuardTiles(mine)
  // (once everybody who sets this siege up has had their say, and before its first picture)
  queueMicrotask(() => mine.post())
  return mine
}

/** The announcer belongs to the siege's stage (private there), which is known from the moment the walk-up ends. */
function listen(): () => void {
  const was = Stage3.prototype.go
  const mine = function (this: Stage3): void {
    was.call(this)
    if (guard?.match !== this.match) return
    const { h } = this as unknown as { h?: { announce?(text: string): void } }
    guard.say = (text) => h?.announce?.(text)
  }
  Stage3.prototype.go = mine
  return () => {
    if (Stage3.prototype.go === mine) Stage3.prototype.go = was
  }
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
  id: 'siege-outer-guard',
  label: 'Outer guard before the wall',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    const stay = joinSieges(muster)
    const deaf = listen()
    return () => {
      stay()
      deaf()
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
