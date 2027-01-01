import type { FeaturePlugin } from '../types.ts'

// Jump has two readers. A pointer press queues a move, while touch events
// also start a jump and keep flight going until the button is released.
const plugin: FeaturePlugin = {
  id: 'jump-touch-handoff',
  label: 'Keep Jump held when thumbs overlap',

  mount(ctx) {
    if (typeof document === 'undefined') return
    const jump = document.getElementById('btn-jump')
    if (!jump) return

    const listeners = new AbortController()
    const capture = { capture: true, signal: listeners.signal }
    const fingers = new Set<number>()
    const reset = () => fingers.clear()
    const lift = (e: PointerEvent) => { fingers.delete(e.pointerId) }

    // Match input listens on window in capture. Count only fingers on Jump,
    // so steering with the other thumb never costs the first press.
    window.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return
      if (e.isPrimary) reset()
      if (e.target !== jump || ctx.phase !== 'play' || ctx.paused) return
      fingers.add(e.pointerId)
      if (fingers.size > 1) e.stopImmediatePropagation()
    }, capture)
    window.addEventListener('pointerup', lift, capture)
    window.addEventListener('pointercancel', lift, capture)
    window.addEventListener('blur', reset, capture)
    document.addEventListener('visibilitychange', reset, capture)

    // Touch identifiers and pointer IDs are separate. Use the button's own
    // contact list here, including when multiple fingers change together.
    const filter = (e: TouchEvent) => {
      const remaining = e.targetTouches.length
      if (e.type === 'touchstart') {
        if (remaining <= e.changedTouches.length) return
      } else if (remaining === 0) {
        reset()
        return
      }
      if (e.cancelable) e.preventDefault()
      e.stopImmediatePropagation()
    }
    for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) {
      jump.addEventListener(type, filter, { ...capture, passive: false })
    }
    return () => listeners.abort()
  },
}

export default plugin
