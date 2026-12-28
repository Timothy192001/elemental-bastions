import type { FeaturePlugin } from '../types.ts'

// The four quick orders and the second row already have a name and a short
// explanation. Keep both lines and let the tile grow when the text wraps.
// Leave the separate raid drawer and its controls alone.
const CSS = `
body.eb-phone .ebod-siege.ebho .ebod-open {
  min-width: 88px;
  padding-inline: 7px;
  gap: 5px;
}
body.eb-phone .ebod-siege.ebho .ebod-open svg {
  width: 18px;
  height: 18px;
}
/* The upright status card starts 22px above the opener's bottom. Allow
   for the timer and capture rows even on phones shorter than 780px. */
@media (orientation: portrait) and (max-width: 600px) {
  /* The announcer occupies the same strip as the open drawer. */
  body.eb-phone.eb-siege.ebmo-open #ebf-call { visibility: hidden; }
  .ebsg-root:has(.ebsg-timer:not([hidden])) { --ebsco-timer: 13px; }
  .ebsg-root:has(.ebsg-taken:not([hidden])) { --ebsco-capture: 13px; }
  body.eb-phone .ebod-siege.ebho .ebod-drawer {
    margin-top: calc(46px + var(--ebsco-timer, 0px) + var(--ebsco-capture, 0px));
  }
}
/* Three trap labels share one row on More. On the narrowest phones
   use the icon column for text instead of clipping the names. */
@media (max-width: 374px) {
  body.eb-phone .ebod-siege.ebho-2 .ebot-tile {
    grid-template-columns: 1fr;
    text-align: center;
    padding-inline: 1px;
  }
  body.eb-phone .ebod-siege.ebho-2 .ebot-tile svg { display: none; }
}
body.eb-phone .ebod-siege.ebho:not(.ebho-2) .ebod-drawer {
  padding: 5px;
  gap: 4px;
}
body.eb-phone .ebod-siege.ebho:not(.ebho-2) .ebod-tile:is([data-id], .ebho-order, .ebho-more) {
  min-height: 44px;
  padding-block: 2px;
  border-radius: 9px;
}
body.eb-phone .ebod-siege.ebho:not(.ebho-2) .ebod-tile:is([data-id]:not([data-id=guns]), .ebho-order) {
  gap: 1px;
  padding-inline: 2px;
}
body.eb-phone .ebod-siege.ebho:not(.ebho-2) .ebod-tile:is([data-id]:not([data-id=guns]), .ebho-order) > svg {
  display: none;
}
`

const plugin: FeaturePlugin = {
  id: 'siege-compact-orders',
  label: 'Compact siege orders on phones',
  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
