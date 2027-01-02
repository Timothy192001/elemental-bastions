import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'combat-pause-key-repeat',
  label: 'Keep pause menu keys separate from combat input',
  mount(ctx) {
    function menuKey(event: KeyboardEvent): void {
      if (ctx.phase !== 'play') return
      // Focus moves to Resume on pause. Only a fresh toggle should
      // reach the window handler, even if repeats now target a button.
      if (event.code === 'KeyP' || event.key === 'Escape') {
        if (event.repeat) event.stopPropagation()
        return
      }
      // Let the focused control handle the key and keep its default
      // action (Space activates Resume). The window input handler would
      // cancel it and queue a jump. Keyup still releases pre-pause holds.
      if (ctx.paused) event.stopPropagation()
    }

    document.addEventListener('keydown', menuKey)
    return () => document.removeEventListener('keydown', menuKey)
  },
}

export default plugin
