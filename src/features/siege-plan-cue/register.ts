import type { FeaturePlugin } from '../types.ts'

// The compact flag normally clips the Orders text. A two-stage plan has
// no ordinary order dot, and its phase can change with the tray closed.
// Reuse the live label only while the space beside the flag is free.
const active = 'body.ebsc-on .ebsg-root:not(.ebod-full) .ebod-siege'
  + ':has(.ebbp-row [data-plan][aria-pressed=true]):not(:has(.ebmo-warn:not([hidden])))'
  + ' > .ebod-open[aria-expanded=false]'

const plugin: FeaturePlugin = {
  id: 'siege-plan-cue',
  label: 'Active battle plan on the Orders flag',
  mount() {
    const style = document.createElement('style')
    style.textContent = `
      ${active} {
        display:flex; width:max-content; padding:0 10px 0 8px; gap:6px;
        background:rgba(29,23,14,.94); opacity:1;
      }
      ${active} > span {
        position:static; width:auto; height:auto; overflow:visible; clip-path:none;
      }
      ${active} small {font-size:12px; font-weight:600; color:#f1ce88}
      ${active}.ebbp-now {border-color:#ffad70; background:#492410}
      ${active}.ebbp-now small {color:#ffddba}

      /* Leave the map and status card clear on narrow phones. */
      @media (max-width:374px) {
        ${active} {padding:0 3px; text-align:center}
        ${active} > svg {display:none}
        ${active} small {font-size:11px}
      }
    `
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
