import type { FeaturePlugin } from '../types.ts'

// Keep the champion in the same place through Orders, More and the squad
// cards. The siege already owns the bar, its health, and its attack warning.
const CSS = `
body.eb-phone.eb-siege.eb-siege-champion {
  --ebcc-inset: max(10px, env(safe-area-inset-left));
  --ebcc-scale: var(--eb-hud, 1);
  /* Stop 13px before Pause at 50vw + 28px. Reserve 120px for two
     lines of champion text and 8px between bars. Only player health
     and its left inset are zoomed (see phone-hud.ts). */
  --ebcc-end: calc(50vw + 15px);
  --ebcc-hp: min(210px, 30vw, calc((var(--ebcc-end) - 120px - 8px) / var(--ebcc-scale) - var(--ebcc-inset)));
}
body.eb-phone.eb-siege.eb-siege-champion #hud #vitals {
  max-width: var(--ebcc-hp);
}
body.eb-phone.eb-siege.eb-siege-champion #ebw-bar:not([hidden]) {
  zoom: 1;
  transform: none;
  top: max(8px, env(safe-area-inset-top));
  left: calc((var(--ebcc-inset) + var(--ebcc-hp)) * var(--ebcc-scale) + 8px);
  right: calc(100% - var(--ebcc-end));
  width: auto;
  max-width: 240px;
  margin-inline: auto;
  padding: 1px 4px 2px;
  box-sizing: border-box;
  border-radius: 7px;
  background: rgba(20,17,14,.78);
}
body.eb-phone.eb-siege.eb-siege-champion #ebw-bar .ebw-name {
  font-size: clamp(10px, calc(11px * var(--ebcc-scale)), 11px);
  line-height: 1;
  letter-spacing: .02em;
  text-wrap: balance;
}
body.eb-phone.eb-siege.eb-siege-champion #ebw-bar .ebw-track {
  box-sizing: border-box;
  height: 6px;
  margin-top: 2px;
}
/* The upright siege moves Orders down 36px. Use that row beneath
   player health, ending before the 80px map. */
@media (max-width: 600px) and (orientation: portrait) {
  body.eb-phone.eb-siege.eb-siege-champion #hud #vitals { max-width: none; }
  body.eb-phone.eb-siege.eb-siege-champion #ebw-bar:not([hidden]) {
    top: calc(max(8px, env(safe-area-inset-top)) + 40px);
    left: var(--ebcc-inset);
    right: calc(max(8px, env(safe-area-inset-right)) + 90px);
    max-width: 292px;
    margin-inline: 0;
  }
}
`

const plugin: FeaturePlugin = {
  id: 'siege-champion-clearance',
  label: 'Keep champion health clear of Siege Orders',
  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
