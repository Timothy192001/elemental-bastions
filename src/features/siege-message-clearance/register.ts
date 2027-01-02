import type { FeaturePlugin } from '../types.ts'

// Keep the existing live regions, text and display times. The city banner
// normally crosses the clock, capture progress and the open Orders tray.
const phone = 'body.eb-phone.eb-siege.ebe-ontouch[data-state="play"]'
const css = `
${phone} .ebcs-say {
  transform: none;
  margin-inline: auto;
  top: auto;
  bottom: calc(max(10px, env(safe-area-inset-bottom)) + var(--ebsm-gap, 26px));
  left: calc(env(safe-area-inset-left) + 140px);
  right: calc(max(4px, env(safe-area-inset-right)) + 332 * var(--ebe-u, 1px));
  width: auto;
  max-width: 340px;
  padding: 5px 9px;
  border-radius: 8px;
  border-color: #b9935f;
  background: rgba(20,17,14,.91);
  font-size: 12px;
  line-height: 1.25;
  text-wrap: balance;
}

/* A ready Surge adds one line just above stamina. */
${phone}:has(.ebzu-say.on) .ebcs-say { --ebsm-gap: 50px; }

/* Wide phones have room below the map and beside the announcer.
   On shorter screens keep the notice between the stick and the moves. */
@media (orientation: landscape) and (min-width: 831px) and (min-height: 390px) {
  ${phone} .ebcs-say {
    left: auto;
    right: max(8px, env(safe-area-inset-right));
    width: 232px;
    top: calc(max(8px, env(safe-area-inset-top)) + 87px);
    bottom: auto;
  }
}

@media (orientation: portrait) and (max-width: 600px) {
  /* Same touch scale and bottom inset as the stamina strip. */
  ${phone} .ebcs-say {
    left: max(10px, env(safe-area-inset-left));
    right: max(10px, env(safe-area-inset-right));
    bottom: calc(max(4px, env(safe-area-inset-bottom)) + 264 * var(--ebe-u, 1px) + var(--ebsm-gap, 26px));
  }

  /* In the compact view use the gap between the flag and the
     objective card, away from both the fighter and the move buttons.
     The squad cards and gate warnings need this space themselves. */
  ${phone}:not(.ebmo-warned):not(:has(.ebod-full)) .ebcs-say {
    top: calc(max(8px, env(safe-area-inset-top)) + 72px);
    bottom: auto;
    left: calc(max(10px, env(safe-area-inset-left)) + 54px);
    right: calc(max(8px, env(safe-area-inset-right)) + clamp(144px, 42vw, 166px));
    max-width: 226px;
    padding: 4px 5px;
    font-size: clamp(11px, 3.1vw, 12px);
    line-height: 1.2;
  }

  /* The last capture row extends below the normal caption position. */
  ${phone}.ebe-open #ebf-call {
    top: calc(max(8px, env(safe-area-inset-top)) + 186px);
  }

  /* In squad view the defensive stances and cards occupy the left
     column. Leave space for the announcer's padded lines on the right. */
  ${phone}.ebe-open:has(.ebsg-root.ebod-full) #ebf-call {
    width: min(126px, calc(100vw - 246px));
    font-size: clamp(12px, 3.6vw, 15px);
    overflow-wrap: anywhere;
  }
}
`

const plugin: FeaturePlugin = {
  id: 'siege-message-clearance',
  label: 'Keep Siege messages clear of objectives and orders',
  mount() {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    return () => style.remove()
  },
}

export default plugin
