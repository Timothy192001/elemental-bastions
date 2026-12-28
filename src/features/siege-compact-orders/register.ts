import type { FeaturePlugin } from '../types.ts'

// Keep the open drawer clear of the siege status and leave room for trap names.
const CSS = `
/* The compact flag has its own width, but the touch controls also set
   a minimum for the old text button. That minimum reaches into Squad 1. */
body.eb-phone.ebsc-on.ebe-ontouch .ebod-siege .ebod-open {
  min-width: 44px;
  padding-inline: 0;
}
/* The upright status card starts just above the drawer. Allow
   for the timer and capture rows even on phones shorter than 780px. */
@media (orientation: portrait) and (max-width: 600px) {
  /* The announcer occupies the same strip as the open drawer. */
  body.eb-phone.eb-siege.ebmo-open #ebf-call { visibility: hidden; }
  .ebsg-root:has(.ebsg-timer:not([hidden])) { --ebsco-timer: 13px; }
  .ebsg-root:has(.ebsg-taken:not([hidden])) { --ebsco-capture: 13px; }
  body.eb-phone .ebod-siege.ebho .ebod-drawer {
    margin-top: calc(48px + var(--ebsco-timer, 0px) + var(--ebsco-capture, 0px));
  }
}
/* The three trap labels get less than 90px each in the compact drawer.
   Keep their counts and names together without narrowing the tap area. */
body.eb-phone.ebsc-on .ebod-siege.ebho-2 .ebot-tile {
  grid-template-columns: 1fr;
  text-align: center;
  padding-inline: 1px;
}
body.eb-phone.ebsc-on .ebod-siege.ebho-2 .ebot-tile svg { display: none; }
`

const plugin: FeaturePlugin = {
  id: 'siege-compact-orders',
  label: 'Siege orders clearance on phones',
  mount() {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
