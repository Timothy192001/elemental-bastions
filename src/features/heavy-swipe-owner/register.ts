import { usesDepth, type ModeId } from '../../game/modes.ts'
import { GESTURE } from '../../game/touch-gesture.ts'
import type { FeaturePlugin } from '../types.ts'

let cancelSwipe: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'heavy-swipe-owner',
  label: 'Keep a Heavy swipe with the finger that started it',
  mount(ctx) {
    if (typeof document === 'undefined') return
    const punch = document.getElementById('btn-attack')
    if (!punch) return
    const button = document.getElementById('ebb-heavy')
    const listeners = new AbortController()
    const { signal } = listeners
    let pointer = -1
    let startY = 0
    let charging = false
    let touch = false

    // Two fingers may drum out light punches. Once a swipe is recognised,
    // another down on Punch would replace the id watched by heavy-input.
    window.addEventListener('pointerdown', e => {
      if (!(e.target instanceof Element) || !punch.contains(e.target)) return
      if (ctx.phase !== 'play' || ctx.paused || !usesDepth(ctx.mode as ModeId)) return
      // A new primary touch means the browser has lost the previous one.
      if (pointer >= 0 && touch && e.pointerType === 'touch' && e.isPrimary) cancel()
      // Full controls have a separate Heavy button.
      if (charging && pointer !== e.pointerId && !button?.offsetWidth) {
        e.preventDefault()
        e.stopImmediatePropagation()
        return
      }
      pointer = e.pointerId
      touch = e.pointerType === 'touch'
      startY = e.clientY
      charging = false
    }, { capture: true, signal })
    window.addEventListener('pointermove', e => {
      if (pointer === e.pointerId && startY - e.clientY >= GESTURE.swipe) charging = true
    }, { signal })

    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      pointer = -1
      charging = false
    }
    window.addEventListener('pointerup', end, { signal })
    window.addEventListener('pointercancel', end, { signal })

    // A lost touch can leave the game's swipe flag set. Send its usual
    // cancellation only when the matching up or cancel never arrived.
    const cancel = cancelSwipe = () => {
      if (pointer < 0) return
      const pointerId = pointer
      pointer = -1
      charging = false
      window.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId }))
    }
    punch.addEventListener('lostpointercapture', e => {
      if (e.pointerId === pointer) cancel()
    }, { signal })
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('pagehide', cancel, { signal })
    document.addEventListener('visibilitychange', cancel, { signal })
    return () => {
      cancel()
      listeners.abort()
      if (cancelSwipe === cancel) cancelSwipe = undefined
    }
  },
  onModeChange() { cancelSwipe?.() },
}

export default plugin
