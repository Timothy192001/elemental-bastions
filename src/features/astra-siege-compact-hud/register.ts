// A compact siege HUD: while a base siege is played (War Gate, Attack or Defend) its controls are small and kept to the
// corners, so the field stays open. The Orders button becomes a small flag with a dot in the colour of the order that
// stands, the drawer and the squad-by-squad view behind it are flatter, the status and map are lighter, and the combat
// buttons are drawn closer into their corner. No button is added or taken away. README.md.
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Compact, type Looks } from './compact.ts'
import { CSS } from './styles.ts'

let compact: Compact | null = null
const looks: Looks = { reduceMotion: false, quality: 'auto' }

/** The settings as the plugin needs them, read into one object (a few times a second, never a new one). */
function readLooks(): Looks {
  try {
    const s = getSettings()
    looks.reduceMotion = s.reduceMotion
    looks.quality = s.quality
  } catch {
    // (no settings: the page's own look stands)
  }
  return looks
}

const plugin: FeaturePlugin = {
  id: 'astra-siege-compact-hud',
  label: 'Compact siege HUD',

  mount() {
    const style = document.createElement('style')
    style.id = 'ebsc-css'
    style.textContent = CSS
    document.head.append(style)
    compact = new Compact(document, readLooks)
    return () => {
      compact?.dispose()
      compact = null
      style.remove()
    }
  },

  onModeChange() {
    compact?.poke()
  },

  update(ctx, dt) {
    compact?.update(ctx.mode, ctx.phase, dt)
  },
}

export default plugin
