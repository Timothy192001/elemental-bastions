// Ladders: an order of an attack at the War Gate. The squad at the wall raises two ladders and climbs it, and fights the guards
// and the turrets' crews up there. No button is added to the screen: it is in the Orders tray, behind More. README.md.
import { Stage3, joinSieges, type Muster } from '../../bases/integration/stage3/index.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { LadderLooks } from './looks.ts'
import { LADDER } from './rules.ts'
import { Escalade } from './siege.ts'
import { CSS, LadderTile } from './tile.ts'

let game: FeatureContext | null = null
let escalade: Escalade | null = null
let looks: LadderLooks | null = null
let tile: LadderTile | null = null
/** the siege has been on the screen (it is told of while it is still being built) */
let seen = false

function leave(): void {
  tile?.dispose()
  looks?.dispose()
  escalade?.dispose()
  tile = looks = escalade = null
  seen = false
}

/** Only the player's own attack. */
export const muster: Muster = (m) => {
  leave()
  if (m.o.player !== 'attacker') return null
  const mine = (escalade = new Escalade(m))
  if (game) {
    // (behind the loading screen: in the scene and empty, so its shader is made with all the others)
    looks = new LadderLooks(heightAt, true)
    game.scene.add(looks.mesh)
    tile = new LadderTile(mine)
  }
  return mine
}

/** The announcer belongs to the siege's stage (private there), which is known from the moment the walk-up ends. */
function listen(): () => void {
  const was = Stage3.prototype.go
  const mine = function (this: Stage3): void {
    was.call(this)
    if (escalade?.match !== this.match) return
    const { h } = this as unknown as { h?: { announce?(text: string): void } }
    escalade.say = (text) => h?.announce?.(text)
  }
  Stage3.prototype.go = mine
  return () => {
    if (Stage3.prototype.go === mine) Stage3.prototype.go = was
  }
}

/** On the window from the start, so before the siege's own. Only while the tray is open. */
const key = (e: KeyboardEvent): void => {
  if (e.code !== LADDER.key || !tile?.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || game?.paused) return
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[aria-modal=true]:not([hidden])')?.checkVisibility()) return
  tile.press()
  e.preventDefault()
  e.stopImmediatePropagation()
}

const plugin: FeaturePlugin = {
  id: 'siege-scaling-ladders',
  label: 'Scaling ladders for an attack',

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
    if (!escalade || !looks || !tile || ctx.mode !== 'siege') return
    seen = true
    looks.show(escalade.ladders)
    tile.update(dt)
  },
}

export default plugin
