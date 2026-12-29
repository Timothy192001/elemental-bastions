import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'combat-move-art',
  label: 'Keep move artwork from catching taps outside the button',
  mount() {
    // The cooldown SVG and timer have rectangular boxes even at zero
    // opacity. A corner of Dodge can take a tap on the move above it.
    // Leave hit testing to the rounded button and its own touch margin.
    const style = document.createElement('style')
    style.textContent = 'body.ebe-ontouch #ebe-touch .ebe-mv > * { pointer-events: none; }'
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
