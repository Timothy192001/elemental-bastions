// The team duel's own CSS, prefix `ebtm-`: the question at the door, and what is added to the duel's bar.
const side = (s: string): string => `max(8px,env(safe-area-inset-${s},0px))`

const CSS = `
.ebtm-veil{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:${side('top')} ${side('right')} ${side('bottom')} ${side('left')};background:rgba(8,7,10,.78);font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;color:#f3e6c8;-webkit-tap-highlight-color:transparent}
.ebtm-veil *{box-sizing:border-box}
.ebtm-sheet{width:min(640px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;padding:14px 16px;border:1px solid rgba(243,230,200,.3);border-radius:14px;background:rgba(20,17,14,.97);text-align:center}
.ebtm-sheet h2{margin:0 0 10px;font:600 21px/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtm-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.ebtm-veil button{min-height:44px;margin:0;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(243,230,200,.06);color:inherit;font:inherit;cursor:pointer;touch-action:manipulation}
.ebtm-veil button:hover,.ebtm-veil button:focus-visible{border-color:#ffdf8a;background:rgba(226,184,74,.18)}
.ebtm-veil button:focus-visible{outline:3px solid #fff3d6;outline-offset:2px}
.ebtm-card{display:flex;flex-direction:column;align-items:center;gap:5px;padding:14px 8px}
.ebtm-card b{font-size:28px;line-height:1;color:#ffe08c}
.ebtm-card strong{font-size:16px}
.ebtm-card small{font-size:12.5px;color:#d3c7ac}
.ebtm-who{display:flex;gap:12px;height:16px}
.ebtm-who u,.ebtm-who s{display:flex;gap:3px;text-decoration:none;color:#8fd3ff}
.ebtm-who s{color:#ff9a7a}
.ebtm-who i{width:9px;height:16px;border-radius:5px 5px 2px 2px;background:currentColor}
.ebtm-back{margin-top:12px!important;padding:6px 30px}
@media (max-width:520px){.ebtm-cards{grid-template-columns:1fr}.ebtm-card{display:grid;grid-template-columns:64px 1fr auto;gap:0 10px;justify-items:start;text-align:left;padding:12px 14px}.ebtm-card b{grid-row:1/3;align-self:center;font-size:24px}.ebtm-who{grid-column:3;grid-row:1/3;align-self:center;gap:8px}.ebtm-card strong{grid-column:2;grid-row:1}.ebtm-card small{grid-column:2;grid-row:2}}
/* in the fight: what the bar says of two people and their rounds gives way; the bars say who fell, so the kill feed under
   them does too, and a Challenge is between two */
body.ebtm-on .ebd-side.foe>:not(.ebtm-side),body.ebtm-on .ebd-time,body.ebtm-on .ebd-pips,body.ebtm-on #ebd-call,body.ebtm-on #ebj-dojo,body.ebtm-on [class^="ebj-"],body.ebtm-on [id^="ebj-"],body.ebtm-on #ebf-call,body.ebtm-on .ebc-feed,body.ebtm-on #ebb-challenge{display:none!important}
.ebtm-side{display:flex;flex-direction:column;gap:4px;width:100%;margin-top:3px}
.ebtm-side.theirs{margin-top:0}
.ebtm-bar{display:grid;grid-template-columns:5.6em 1fr;gap:6px;align-items:center;transition:opacity .4s}
.ebtm-side.mine .ebtm-bar{width:78%}
.ebtm-side.theirs .ebtm-bar{grid-template-columns:1fr 5.6em}
.ebtm-side.theirs .ebtm-name{order:2;text-align:right}
.ebtm-name{font-size:11px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ebtm-hp{height:8px;border:1px solid rgba(255,230,170,.5);border-radius:3px;background:rgba(10,8,12,.8);overflow:hidden}
.ebtm-side.theirs .ebtm-hp{height:10px}
.ebtm-fill{height:100%;background:var(--t);transform-origin:0 50%;transition:transform .18s ease-out}
.ebtm-side.theirs .ebtm-fill{transform-origin:100% 50%}
.ebtm-bar.down{opacity:.45}
.ebtm-bar.down .ebtm-name{text-decoration:line-through}
.ebtm-time{font-size:22px;line-height:1;font-variant-numeric:tabular-nums}
.ebtm-count{margin-top:3px;color:#ffd56a;font-size:12px;white-space:nowrap}
.ebtm-call{position:absolute;left:50%;top:38%;z-index:7;transform:translate(-50%,-50%);pointer-events:none;text-align:center;font:700 44px/1.1 system-ui,sans-serif;letter-spacing:.1em;color:#ffe6a8;text-shadow:0 2px 10px #000;text-transform:uppercase}
.ebtm-call[hidden]{display:none}
.ebtm-call.long{width:min(80vw,560px);font-size:20px;letter-spacing:.02em;text-transform:none}
body.eb-phone .ebtm-call:not(.long){font-size:30px}
body.eb-phone .ebtm-call.long{font-size:16px}
body.eb-phone .ebtm-name{font-size:10px}
body.eb-phone .ebtm-hp,body.eb-phone .ebtm-side.theirs .ebtm-hp{height:7px}
body.eb-phone .ebtm-time{font-size:17px}
body.eb-phone .ebtm-side{gap:3px}
@media (max-width:520px){.ebtm-bar,.ebtm-side.theirs .ebtm-bar{grid-template-columns:1fr;gap:1px}.ebtm-side.theirs .ebtm-name{order:0}.ebtm-side.mine .ebtm-bar{width:100%}}
`

export function addStyles(): HTMLStyleElement {
  const s = document.createElement('style')
  s.id = 'ebtm-css'
  s.textContent = CSS
  document.head.append(s)
  return s
}
