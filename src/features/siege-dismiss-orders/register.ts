import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-dismiss-orders',
  label: 'Cancel unfinished Siege orders when the drawer closes',
  mount(ctx) {
    // The drawer captures one pointer, but individual tiles can track
    // other fingers too. Hiding a captured button doesn't cancel its tap.
    const held = new Map<number, HTMLButtonElement>()
    const watch = new MutationObserver(cancelAll)

    function cancelAll(): void {
      watch.disconnect()
      for (const [pointerId, button] of held) {
        // Clear both the tile's tap and the drawer's pressed state.
        button.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }))
      }
      held.clear()
    }

    function down(e: PointerEvent): void {
      if (ctx.mode !== 'siege' || e.button !== 0 || !(e.target instanceof Element)) return
      const button = e.target.closest('button')
      const drawer = button?.closest<HTMLElement>('.ebod-siege .ebod-drawer')
      if (!button || !drawer || drawer.hidden) return
      // Observe only while pressed. Even closing and reopening before
      // release must retire the old press.
      if (!held.size) watch.observe(drawer, { attributeFilter: ['hidden'] })
      held.set(e.pointerId, button)
    }

    function end(e: PointerEvent): void {
      // A successful order itself closes the drawer. Forget that finger
      // before the tile acts so only the other taps are cancelled.
      if (held.delete(e.pointerId) && !held.size) watch.disconnect()
    }

    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', end, true)
    document.addEventListener('pointercancel', end, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', end, true)
      document.removeEventListener('pointercancel', end, true)
      cancelAll()
    }
  },
}

export default plugin
