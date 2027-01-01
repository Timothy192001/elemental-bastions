import { controlsIn } from '../mobile-combat-touch-polish/register.ts'
import { FIGHT } from '../mobile-combat-touch-polish/touches.ts'
import type { FeaturePlugin } from '../types.ts'

const fields = ['conquest', 'stand', 'assault', 'depth']
let release: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'field-guard-hold',
  label: 'Keep Block with the thumb that raised it',
  mount(ctx) {
    const guard = FIGHT.guard
    if (typeof window === 'undefined' || !guard) return
    const listeners = new AbortController()
    const capture = { capture: true, signal: listeners.signal }
    let button: Element | null = null
    let owner = -1

    // Use the HUD's normal cancellation path even if the button was removed.
    const cancel = () => {
      const held = button
      button = null
      held?.dispatchEvent(new PointerEvent('pointercancel', { pointerId: owner, pointerType: 'touch', bubbles: true }))
    }
    release = cancel

    window.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return
      if (button && (e.isPrimary || !button.isConnected)) cancel()
      if (!fields.includes(ctx.mode) || controlsIn(ctx.mode)?.guard || ctx.phase !== 'play' || ctx.paused) return
      const target = e.target instanceof Element && e.target.closest(guard)
      if (!target) return
      if (button) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      button = target
      owner = e.pointerId
      // Keep releases on the button even if the thumb slides off its icon.
      try { target.setPointerCapture(owner) } catch { /* The pointer may already be gone. */ }
    }, capture)

    // The HUD clears Block on any release, including the capture loss after
    // a lift. Only the original press may do that. Keep separate taps instant.
    const finish = (e: PointerEvent) => {
      if (!button || e.pointerType !== 'touch') return
      const here = e.target instanceof Node && button.contains(e.target)
      if (e.pointerId === owner) {
        if (here) button = null
        else cancel()
      } else if (here) e.stopImmediatePropagation()
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      window.addEventListener(type, finish, capture)
    }
    window.addEventListener('blur', cancel, { signal: listeners.signal })
    window.addEventListener('pagehide', cancel, { signal: listeners.signal })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancel()
    }, { signal: listeners.signal })
    return () => {
      listeners.abort()
      cancel()
      release = undefined
    }
  },
  onModeChange() { release?.() },
}

export default plugin
