// The raid on the walkable base ("Defend" there), on a phone: its buttons are smaller and lie together under the right thumb,
// none over the hero. A stylesheet and nothing else: no button is added or lost, nothing runs in a frame. README.md.
import type { FeaturePlugin } from '../types.ts'
import { CSS } from './layout.ts'

const plugin: FeaturePlugin = {
  id: 'raid-compact-hud',
  label: 'Compact raid HUD',
  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
