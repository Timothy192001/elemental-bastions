import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-dismiss-orders',
  label: 'Cancel unfinished Siege orders when the drawer closes or changes page',
  mount(ctx) {
    // The drawer captures one pointer, but individual tiles can track
    // other fingers too. Hiding a captured button doesn't cancel its tap.
    const held = new Map<number, HTMLButtonElement>()
    const watch = new MutationObserver(changes => {
      for (const change of changes) {
        if (change.attributeName === 'hidden') return cancelAll()
        // More and Squad lanes hide tiles with CSS. Check each old value
        // so switching away and back in one turn still retires the press.
        const before = change.oldValue?.split(/\s+/) ?? []
        const now = (change.target as HTMLElement).classList
        if (before.includes('ebho-2') !== now.contains('ebho-2') ||
            before.includes('eblo-page') !== now.contains('eblo-page')) return cancelAll()
      }
    })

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
      const drawer = button?.closest<HTMLElement>('.ebod-drawer')
      const root = drawer?.closest('.ebod-siege')
      if (!button || !drawer || !root || drawer.hidden) return
      // Observe only while pressed. Even closing and reopening before
      // release must retire the old press.
      if (!held.size) {
        watch.observe(drawer, { attributeFilter: ['hidden'] })
        watch.observe(root, { attributeFilter: ['class'], attributeOldValue: true })
      }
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
