// The words of a base siege, readable: the announcer's lines lie on a dark plate as long as their words, and the clock stays
// inside its card. Styles only, there from the start and waiting for `body.eb-siege`: nothing runs in a frame. README.md.
import type { FeaturePlugin } from '../types.ts'
import { CSS } from './styles.ts'

const plugin: FeaturePlugin = {
  id: 'siege-clear-words',
  label: 'Readable siege announcer and clock',
  mount() {
    const style = document.createElement('style')
    style.id = 'siege-clear-words-css'
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
