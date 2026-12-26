// Touch in a fight: steadier buttons in the duels and sieges, a ring round the thumb while a move charges, and orders at the
// War Gate that any finger can give. Adds no button. README.md.
import { chargeNow } from '../../game/hold-charge.ts'
import { getSettings } from '../../game/settings.ts'
import { holds } from '../combat-feel-hitstop/meter.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ChargeRing, RING_CSS } from './ring.ts'
import { BASE, DOWN, FIGHT, Touches, type Controls } from './touches.ts'

const CSS = `
body :is(#stick,#lookpad,#pad button,.ebga button,.ebga-gate button,.ebcw button,.ebut button,.ebrc-pill,.ebwd-throw){touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
body .${DOWN}{filter:brightness(1.4)}
${RING_CSS}`

/** Milliseconds the phone shakes (one that can; an iPhone's browser cannot). */
export const BUZZ = { begin: 8, full: 24, order: 12 } as const

const FIGHTS: readonly string[] = ['duel', 'trial', 'trial2', 'siege']
export const controlsIn = (mode: string): Controls | null => (FIGHTS.includes(mode) ? FIGHT : mode === 'city' ? BASE : null)

const buzz = (ms: number): void => {
  if (!getSettings().vibration || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(ms)
  } catch {
    // not allowed here
  }
}
const calm = (): boolean => getSettings().reduceMotion
const inMatch = (): Element | null => document.getElementById('touch')
const inBase = (): Element | null => document.querySelector('.ebct-root')

let touches: Touches | null = null
let ring: ChargeRing | null = null

const plugin: FeaturePlugin = {
  id: 'mobile-combat-touch-polish',
  label: 'Steadier touch in fights',

  mount() {
    if (typeof document === 'undefined') return
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const mine = (touches = new Touches(window, () => buzz(BUZZ.order)))
    const myRing = (ring = new ChargeRing())
    const away = (): void => mine.releaseAll()
    const hidden = (): void => {
      if (document.hidden) mine.releaseAll()
    }
    window.addEventListener('blur', away)
    window.addEventListener('pagehide', away)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('blur', away)
      window.removeEventListener('pagehide', away)
      document.removeEventListener('visibilitychange', hidden)
      mine.watch(null)
      myRing.hide()
      style.remove()
      touches = ring = null
    }
  },

  onModeChange(_ctx: FeatureContext, mode: string) {
    touches?.watch(controlsIn(mode))
    ring?.hide()
  },

  update(ctx: FeatureContext, dt: number) {
    if (!touches || !ring) return
    // (combat-feel-hitstop has said so in this very frame already: features run in the order of their names)
    touches.frame(dt, holds.still)
    const base = ctx.mode === 'city'
    const tick = ring.update(base ? chargeNow.wall : chargeNow.match, touches.fingers.holding('charge'), base ? inBase : inMatch, calm)
    if (tick) buzz(BUZZ[tick])
  },
}

export default plugin
