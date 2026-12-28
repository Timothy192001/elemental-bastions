// A base siege on a phone with less on the glass: the fight's buttons are smaller, and the five moves are away on the march,
// until something is in reach or the Set button is tapped. No button is added. README.md.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import type { FeaturePlugin } from '../types.ts'
import { CSS, TUCKED } from './styles.ts'
import { TUCK, Tuck, inReach } from './tuck.ts'

const MOVE = '#ebe-touch .ebe-mv:not(.ebe-dodge,.ebe-block)'
const SET = '#ebe-touch .ebe-turn'
/** (an element's buttons stay on the page, hidden, when another's take over) */
const SET_NOW = '#ebe-touch:not([hidden]) .ebe-turn'
const ASK = 'Show the five moves'

let of: SiegeMatch | null = null
let tuck: Tuck | null = null
/** what the page shows now */
let shown = false
/** something is in reach, or the hero was struck since the last look */
let near = false
let wait = 0
let hp = 0
/** the Set button that says ASK, and its own words */
let asking: { set: Element; words: string } | null = null

function show(tucked: boolean): void {
  if (tucked === shown) return
  shown = tucked
  document.body.classList.toggle(TUCKED, tucked)
  if (tucked) {
    const set = document.querySelector(SET_NOW)
    if (!set) return
    asking = { set, words: set.getAttribute('aria-label') ?? '' }
    set.setAttribute('aria-label', ASK)
  } else if (asking) {
    // (it may be hidden by now: the siege is over. Other words: a page was turned by key meanwhile)
    if (asking.set.getAttribute('aria-label') === ASK) asking.set.setAttribute('aria-label', asking.words)
    asking = null
  }
}

function leave(): void {
  show(false)
  of = tuck = null
}

/** Ahead of the button's own: a tap on Set brings the moves out, and only the next one turns the page. */
function pressed(e: Event): void {
  const at = e.target as Element | null
  if (!tuck || typeof at?.closest !== 'function') return
  if (at.closest(MOVE)) tuck.used()
  if (!at.closest(SET) || !tuck.ask()) return
  e.preventDefault()
  e.stopPropagation()
  show(false)
}

const plugin: FeaturePlugin = {
  id: 'siege-compact-hud',
  label: 'Compact siege HUD',
  modes: ['siege'],

  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    document.addEventListener('pointerdown', pressed, true)
    return () => {
      document.removeEventListener('pointerdown', pressed, true)
      leave()
      style.remove()
    }
  },

  update(ctx, dt) {
    const m = ctx.mode === 'siege' ? ctx.hook<SiegeMatch | null>('siegeMatch') : null
    const side = m?.o.player
    if (!m || !side) return leave()
    if (m !== of) {
      leave()
      of = m
      tuck = new Tuck()
      near = false
      wait = 0
      hp = Infinity
    }
    // (the walk-up, the pause menu and the end screen have nothing to put away)
    if (ctx.phase !== 'play' || ctx.paused) return
    if ((wait -= dt) <= 0) {
      wait = TUCK.every
      const me = ctx.player()
      if (!me) return
      near = me.hp < hp || inReach(m.heroTargets(side), me.x, me.z, !tuck!.tucked)
      hp = me.hp
    }
    show(tuck!.step(dt, near || chargeNow.match.on))
  },
}

export default plugin
