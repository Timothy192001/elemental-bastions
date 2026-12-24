// `ebtc-`: the command bar. Its places are what the raid's page leaves free (README.md, "Where it is"): bottom left beside
// the cannon's Fire held sideways, over the button rows and under the state card held upright.
export const CSS = `
.ebtc{position:absolute;inset:0;z-index:8;pointer-events:none;color:#f7f1e3;font:600 11px/1.1 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--b:max(12px,env(safe-area-inset-bottom));
  --cols:3;--gap:6px;--h:53px;--room:calc(50vw - 137px - var(--l));--w:min(124px,calc((var(--room) - (var(--cols) - 1)*var(--gap))/var(--cols)))}
.ebtc[hidden],.ebtc [hidden]{display:none}
.ebtc *{box-sizing:border-box}
.ebtc-grid{position:absolute;left:var(--l);bottom:var(--b);display:grid;grid-template-columns:repeat(var(--cols),var(--w));grid-auto-rows:var(--h);gap:var(--gap)}
.ebtc button{position:relative;overflow:hidden;width:100%;height:100%;margin:0;padding:5px 5px 6px;border-radius:12px;border:1px solid color-mix(in srgb,var(--c) 60%,transparent);background:rgba(15,17,21,.9);color:inherit;font:inherit;
  text-align:left;display:flex;flex-direction:column;justify-content:space-between;gap:2px;pointer-events:auto;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
.ebtc button:focus-visible{outline:2px solid #fff;outline-offset:1px}
.ebtc-line{position:relative;display:flex;align-items:center;justify-content:space-between;gap:3px;width:100%;min-height:16px;white-space:nowrap}
.ebtc-line>svg{width:17px;height:17px;flex:none;color:var(--c)}
.ebtc-name{position:relative;text-wrap:balance;letter-spacing:-.02em}
.ebtc-short{display:none}
.ebtc-open{grid-column:1;grid-row:2}
.ebtc-open[aria-expanded=true]{background:var(--d);border-color:var(--c)}
.ebtc-flags{position:relative;display:flex;gap:3px;width:100%}
.ebtc-flag{position:relative;flex:1;max-width:34px;height:20px;padding-top:3px;text-align:center;font-size:11px;font-variant-numeric:tabular-nums;color:#fff;background:#3a3d44;clip-path:polygon(0 0,100% 0,100% 100%,50% 78%,0 100%);transform-origin:50% 0}
.ebtc-flag i{position:absolute;inset:0;background:var(--m);transform-origin:50% 100%}
.ebtc-flag span{position:relative;text-shadow:0 1px 2px #000}
.ebtc-flag[data-doing=marching]{animation:ebtc-wave .7s ease-in-out infinite alternate}
.ebtc-flag[data-doing=guns]{box-shadow:inset 0 3px #ffd76a}
.ebtc-flag[data-doing=fallen]{opacity:.45}
.ebtc-state{font-size:10px;font-weight:600;font-variant-numeric:tabular-nums;color:#e4dac2}
.ebtc-pips{display:flex;gap:2px}
.ebtc-pips i{width:6px;height:6px;border-radius:50%;border:1px solid #cfc5ac}
.ebtc-pips[data-n="1"] i:nth-child(1),.ebtc-pips[data-n="2"] i:nth-child(-n+2),.ebtc-pips[data-n="3"] i{background:#ffd76a;border-color:#ffd76a}
.ebtc-shade{position:absolute;inset:0;background:rgba(0,0,0,.55);transform-origin:50% 0;transform:scaleY(0)}
.ebtc-bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--c);transform-origin:0 50%;transform:scaleX(0)}
.ebtc-pill[aria-pressed=true]{background:var(--d);border-color:var(--c)}
.ebtc-pill[aria-disabled=true] .ebtc-name{color:#cfc9bb}
.ebtc-pill.ebtc-over,.ebtc-pill:active{border-color:#fff;background:var(--d)}
.ebtc-pill.ebtc-no{animation:ebtc-no .28s}
.ebtc kbd{font:700 9px/1 system-ui;padding:2px 4px;border-radius:3px;background:rgba(255,255,255,.14)}
@media (hover:hover){.ebtc button:hover{border-color:var(--c)}}
@media (pointer:coarse){.ebtc kbd{display:none}}
@keyframes ebtc-wave{from{transform:skewX(-7deg)}to{transform:skewX(7deg)}}
@keyframes ebtc-no{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
/* a small phone held sideways: lower rows under the state card; beside a cannon's Fire there is room for the short names only */
@media (max-width:760px) and (orientation:landscape){.ebtc{--h:48px;--room:min(288px,calc(100vw - var(--l) - var(--r) - 290px))}.ebtc button{padding:3px 5px 4px;gap:1px;line-height:1}
.ebct-root:has(.ebwd-gun:not([hidden])) .ebtc{--room:calc(50vw - 137px - var(--l))}.ebct-root:has(.ebwd-gun:not([hidden])) .ebtc :is(.ebtc-long,.ebtc-open .ebtc-icon){display:none}.ebct-root:has(.ebwd-gun:not([hidden])) .ebtc .ebtc-short{display:inline}}
/* upright: clear of the throws on the right and of the four rows at the bottom */
@media (max-width:675px) and (orientation:portrait){.ebtc{--cols:3;--h:56px;--room:calc(100vw - var(--l) - var(--r) - 78px)}.ebtc-grid{bottom:calc(var(--b) + 240px)}}
@media (prefers-reduced-motion:reduce){.ebtc-flag,.ebtc-pill.ebtc-no{animation:none!important}}
/* wall-defense's own button gives way to this one; its banner keeps clear of the top row and of the state card */
.ebwd.ebtc-on .ebwd-dock{display:none}
@media (max-height:480px){.ebwd.ebtc-on .ebwd-banner{top:calc(var(--t) + 50px);width:min(430px,calc(100vw - 2*var(--l) - 324px))}.ebwd.ebtc-on .ebwd-flag{padding:4px 28px 5px}.ebwd.ebtc-on .ebwd-say{margin-top:3px}}
@media (max-width:675px) and (orientation:landscape){.ebwd.ebtc-on .ebwd-banner{top:calc(var(--t) + 108px);width:calc(100vw - 348px)}.ebwd.ebtc-on .ebwd-flag{font-size:15px}}
/* (its own way out goes up over the top row) */
@media (prefers-reduced-motion:no-preference){.ebwd.ebtc-on .ebwd-banner.ebwd-go{animation-name:ebtc-ban}}
@keyframes ebtc-ban{0%{opacity:0;transform:translateX(-50%) scaleX(.25)}9%{opacity:1;transform:translateX(-50%) scaleX(1.04)}14%,86%{opacity:1;transform:translateX(-50%)}100%{opacity:0;transform:translateX(-50%)}}
@media (max-width:675px) and (orientation:portrait){.ebwd.ebtc-on .ebwd-banner{top:calc(max(6px,env(safe-area-inset-top)) + 276px)}}
`
