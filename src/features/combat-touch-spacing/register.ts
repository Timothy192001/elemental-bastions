import type { FeaturePlugin } from '../types.ts'

// The phone pad leaves six layout units between Block and its neighbours.
// A fixed three-pixel extension on both buttons overlaps when Siege scales
// the pad down. Give each side two units and leave room for pixel rounding.
const CSS = `
body.ebe-ontouch #ebe-touch .ebe-mv::before {
  inset: calc(-2 * var(--ebe-u, 1px));
}
/* Follow the move's 19-unit corner at the same distance as its edges.
   Dodge and Block keep their circular hit areas. */
body.ebe-ontouch #ebe-touch .ebe-mv:not(.ebe-dodge, .ebe-block)::before {
  border-radius: calc(21 * var(--ebe-u, 1px));
}
`

const plugin: FeaturePlugin = {
  id: 'combat-touch-spacing',
  label: 'Separate move, dodge and block touch areas',
  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
