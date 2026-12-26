import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'menu-battle-scenes',
  label: 'Fortress courtyard',
  mount() {
    if (typeof document === 'undefined') return
    const art = (import.meta.env?.BASE_URL ?? './') + 'art/'

    // The menu owns the stacking context and visibility. Suppress the old
    // background request while keeping the showcase and controls above us.
    const style = document.createElement('style')
    style.textContent = `
      #menu > .ebav-fortress { display: none; z-index: -2 }
      #menu .ebhub { background: transparent }
      #menu::before {
        content: ""; position: absolute; inset: 0; pointer-events: none; z-index: -1;
        background:
          linear-gradient(90deg, transparent 32%, #09101db3 82%),
          linear-gradient(#080f1c99, transparent 30% 58%, #080e19c9),
          url("${art}menu-base-vista-v2.webp") center / cover no-repeat, #111823;
      }
      @media (orientation: portrait) {
        #menu::before {
          background-image: linear-gradient(#060c18b8, transparent 24% 44%, #080e19e6 90%),
            url("${art}menu-base-vista-v2.webp");
          background-position: 12% center;
          background-size: cover;
        }
      }`
    document.head.append(style)
    return () => {
      style.remove()
    }
  },
}

export default plugin
