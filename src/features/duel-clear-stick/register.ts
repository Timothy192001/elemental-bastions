import type { FeaturePlugin } from '../types.ts'

// Challenge appears as a foe comes into range and acts on touch-down.
// Keep it above the left thumb's starting area, even on short screens.
const CSS = `
@media (orientation: landscape) {
  body.eb-duel.eb-phone.ebe-ontouch #hud #ebb-challenge {
    top: max(2px, env(safe-area-inset-top, 0px)) !important;
    bottom: auto !important;
    left: max(8px, env(safe-area-inset-left, 0px)) !important;
    right: auto !important;
    transform: none;
    box-sizing: border-box;
    min-height: 44px;
    padding: 0 12px;
    font-size: 12px;
    line-height: 1.2;
    letter-spacing: .08em;
  }
}
`

const plugin: FeaturePlugin = {
  id: 'duel-clear-stick',
  label: 'Keep Challenge clear of the movement stick',
  mount() {
    if (typeof document === 'undefined') return
    const style = document.createElement('style')
    style.id = 'ebds-challenge'
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
