// Behind the fallen wall every order sent all squads the same way, and none sent them to the Workshop, which feeds the
// guns, or to the Training Ground, where the defenders' help comes from. Three orders in the Orders tray do. No button is
// added to the screen. README.md.
import { Stage3, joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { StreetFight } from './siege.ts'
import { CSS, StreetTiles } from './tiles.ts'

let game: FeatureContext | null = null
let fight: StreetFight | null = null
let tiles: StreetTiles | null = null
/** the siege the tiles belong to has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tiles?.dispose()
  fight = tiles = null
  seen = false
}

/** Only the player's own attack. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'attacker') return null
  fight = new StreetFight(m)
  if (game) tiles = new StreetTiles(fight)
  return fight
}

/** The announcer belongs to the siege's stage (private there), which is known from the moment the walk-up ends. */
function listen(): () => void {
  const was = Stage3.prototype.go
  const mine = function (this: Stage3): void {
    was.call(this)
    if (fight?.match !== this.match) return
    const { h } = this as unknown as { h?: { announce?(text: string): void } }
    fight.say = (text) => h?.announce?.(text)
  }
  Stage3.prototype.go = mine
  return () => {
    if (Stage3.prototype.go === mine) Stage3.prototype.go = was
  }
}

/** On the window before `siege-battle-plans` (features are mounted by name), whose keys these are before the wall falls. */
const key = (e: KeyboardEvent): void => {
  if (!tiles?.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility() || !tiles.key(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-after-breach',
  label: 'Orders for the streets behind the wall',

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
