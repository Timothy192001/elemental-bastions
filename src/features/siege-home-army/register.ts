// The player's own army before the walls of a base siege they defend, with three orders of its own in the Orders tray:
// hold the roads, draw the attackers under the guns, or all at one squad. No button is added to the screen. README.md.
import { Stage3, joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { SiegeReader, type Reading } from '../siege-minimap-orders/rules.ts'
import { HomeArmy } from './siege.ts'
import { CSS, HomeTiles } from './tiles.ts'

let game: FeatureContext | null = null
let army: HomeArmy | null = null
let tiles: HomeTiles | null = null
/** the siege has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tiles?.dispose()
  army = tiles = null
  seen = false
}

/** Only a base the player defends: their own attack is `siege-field-army`'s. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'defender') return null
  army = new HomeArmy(m)
  if (game) tiles = new HomeTiles(army)
  return army
}

/** The announcer belongs to the siege's stage (private there), which is known from the moment the walk-up ends. */
function listen(): () => void {
  const was = Stage3.prototype.go
  const mine = function (this: Stage3): void {
    was.call(this)
    if (!army || army.match !== this.match) return
    const { h } = this as unknown as { h?: { announce?(text: string): void } }
    army.say = (text) => h?.announce?.(text)
  }
  Stage3.prototype.go = mine
  return () => {
    if (Stage3.prototype.go === mine) Stage3.prototype.go = was
  }
}

/** The squads' row and the rings of `siege-minimap-orders` know the garrison's posts only, and would have them in the yard. */
function tellRow(): () => void {
  const was = SiegeReader.prototype.read
  const mine = function (this: SiegeReader): Reading {
    const seenNow = was.call(this)
    const { m } = this as unknown as { m?: unknown }
    if (!army || army.match !== m || army.match.stage !== 'outer') return seenNow
    for (const s of seenNow.squads) {
      const k = army.mark(s.id)
      if (!k) continue
      s.place = k.place
      if (s.doing !== 'back') s.doing = k.fighting ? 'fighting' : k.goal.there ? 'there' : 'moving'
      seenNow.goals.push(k.goal)
    }
    return seenNow
  }
  SiegeReader.prototype.read = mine
  return () => {
    if (SiegeReader.prototype.read === mine) SiegeReader.prototype.read = was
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
  id: 'siege-home-army',
  label: 'Your army before the walls',

  mount(ctx) {
    game = ctx
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    window.addEventListener('keydown', key, true)
    const stay = joinSieges(muster)
    const deaf = listen()
    const still = tellRow()
    return () => {
      stay()
      deaf()
      still()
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
