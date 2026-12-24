// The strip's and the map's CSS (prefix ebcx-). Both live in the city's own navigation layer (`.ebnv-hud`), in place of its
// dial, and come and go with it. `--ebcx-top`: where the city's row of buttons ends (hud.ts measures it: it wraps).
// The strip has a row of its own under the buttons on a narrow page, and otherwise lies between "Stations" and the map.
const GUIDED = '.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])'
const CSS = `
.ebcx-on{--ebcx-size:96px;--ebcx-row:calc(var(--ebcx-top,52px) + 12px);--ebcx-under:calc(var(--ebcx-top,52px) + 74px)}
.ebcx-on .ebnv-hud .ebnv-dial{display:none}
.ebcx-on .ebnv-hud{top:var(--ebcx-row)!important;align-items:flex-end}
.ebcx-map{display:flex;align-items:flex-end;gap:4px}
.ebcx-map button,.ebcx-strip button{pointer-events:auto;-webkit-tap-highlight-color:transparent}
.ebcx-map .ebcx-disc{position:relative;display:block;width:var(--ebcx-size);height:var(--ebcx-size);padding:0;border-radius:50%;filter:drop-shadow(0 2px 6px rgba(0,0,0,.5))}
.ebcx-disc canvas{display:block;width:100%;height:100%;pointer-events:none}
.ebcx-map .ebcx-whole{display:grid;place-items:center;width:44px;height:44px;padding:0;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78)}
.ebcx-whole svg{width:22px;height:22px}
.ebcx-strip{position:fixed;z-index:1;left:50%;top:calc(var(--ebcx-top,52px) + 6px);height:62px;transform:translateX(-50%);pointer-events:none;
  width:min(360px,calc(100vw - 2*(var(--ebcx-size) + 58px + max(10px,env(safe-area-inset-left,0px),env(safe-area-inset-right,0px)))))}
.ebcx-strip canvas{position:absolute;inset:0 0 auto;width:100%;height:44px}
.ebcx-strip button{position:absolute;left:-22px;top:0;display:flex;justify-content:center;width:44px;height:44px;padding:1px 0 0}
.ebcx-strip button span{display:grid;place-items:center;width:28px;height:28px;border:1.5px solid rgba(243,230,200,.55);border-radius:50%;background:rgba(12,14,20,.86);color:#fff;transition:opacity .2s}
.ebcx-strip svg{width:17px;height:17px}
.ebcx-strip button[data-behind] span{opacity:.62}
.ebcx-strip button[data-goal] span{opacity:1;border-color:#ffd76a;color:#ffd76a;box-shadow:0 0 0 2px rgba(255,215,106,.35)}
.ebcx-strip button.ebcx-ping span{animation:ebcx-ping .9s ease-out}
.ebcx-strip p{position:absolute;left:0;right:0;bottom:0;margin:0;overflow:hidden;font:600 13px/18px "Avenir Next","Segoe UI",sans-serif;text-align:center;white-space:nowrap;text-overflow:ellipsis;
  font-variant-numeric:tabular-nums;text-shadow:0 0 4px #000,0 1px 2px #000}
.ebcx-strip p[data-goal]{color:#ffe3a6}
@keyframes ebcx-ping{0%{box-shadow:0 0 0 0 rgba(255,215,106,.95)}100%{box-shadow:0 0 0 16px rgba(255,215,106,0)}}
/* the city's other pieces keep clear */
.ebcx-on .ebcs-open{top:var(--ebcx-row)!important}
.ebcx-on .ebgd-root .ebgd-hint{top:var(--ebcx-under)!important}
.ebcx-on.ebcs-touring .ebtt-card{top:calc(var(--ebcx-row) + 52px)!important}
body:has(.ebcx-on) .ebcs-say{top:calc(var(--ebcx-under) + 4px)!important}
@media (min-width:601px){.ebcx-on.ebcs-touring .ebtt-card{top:calc(var(--ebcx-under) + 4px)!important}}
/* the tour tells how to walk itself */
.ebcx-on.ebcs-touring .ebct-hint{display:none}
/* (a little to the left: the waypoint's chip under the map reaches further in than the map) */
@media (min-width:601px) and (max-width:950px){.ebcx-on .ebgd-root .ebgd-hint{left:calc(50% - 62px);max-width:calc(100vw - 2*(var(--ebcx-size) + 58px + max(10px,env(safe-area-inset-left,0px),env(safe-area-inset-right,0px))))!important}}
@media (min-width:1000px) and (min-height:560px){.ebcx-on{--ebcx-size:136px}}
@media (max-width:600px){
  .ebcx-strip{width:min(420px,calc(100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)))}
  .ebcx-on{--ebcx-row:var(--ebcx-under)}
  .ebcx-on:not(.ebcs-touring):has(${GUIDED}){--ebcx-row:calc(var(--ebcx-under) + 140px)}
}
/* (the tour's card is too wide to stand beside the map: under it and the waypoint's chip) */
@media (max-width:600px) and (orientation:portrait){.ebcx-on.ebcs-touring .ebtt-card{top:calc(var(--ebcx-row) + var(--ebcx-size) + 60px)!important}}
@media (prefers-reduced-motion:reduce){.ebcx-strip button.ebcx-ping span{animation:none}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addCompassStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebcx-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
