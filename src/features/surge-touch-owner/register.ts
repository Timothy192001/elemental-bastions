import type { FeaturePlugin } from '../types.ts'

// Surge has one held flag. A second fingertip can otherwise end the first
// press early and spend the meter on Ultimate while charging Awakening.
const plugin: FeaturePlugin = {
  id: 'surge-touch-owner',
  label: 'Keep Surge with the finger that pressed it',
  mount() {
    if (typeof document === 'undefined') return
    const button = document.getElementById('ebb-surge-btn')
    if (!button) return

    const listeners = new AbortController()
    const { signal } = listeners
    let owner: number | undefined
    const clear = () => { owner = undefined }

    // Run before the button's own listeners. The thumb on the movement
    // stick may already be the primary pointer when Surge starts.
    const route = (event: PointerEvent) => {
      // Hiding Surge between rounds also clears the game's held state.
      if (!button.classList.contains('ebb-down')) clear()
      if (owner !== undefined && event.pointerId !== owner) {
        if (event.type === 'pointerdown') event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      if (event.type === 'pointerdown') owner = event.pointerId
      else clear()
    }

    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, route, { capture: true, signal })
    }
    window.addEventListener('blur', clear, { signal })
    document.addEventListener('visibilitychange', clear, { signal })
    return () => listeners.abort()
  },
}

export default plugin
