import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'combat-pause-key-repeat',
  label: 'Toggle combat pause once per key press',
  mount(ctx) {
    // Pause moves focus to Resume. Repeats from the same physical press
    // can therefore target a different element, even after resuming.
    // Let focused controls handle the key before the window pause handler.
    function filterRepeat(event: KeyboardEvent): void {
      if (!event.repeat || (event.code !== 'KeyP' && event.key !== 'Escape')) return
      if (ctx.phase === 'play') event.stopPropagation()
    }

    document.addEventListener('keydown', filterRepeat)
    return () => document.removeEventListener('keydown', filterRepeat)
  },
}

export default plugin
