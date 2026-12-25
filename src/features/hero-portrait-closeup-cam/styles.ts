// The CSS of "Inspect Hero", prefix `ebic-`: the button in the city and in the Wardrobe's room, and the bar while it is open.
const FONT = '"Avenir Next","Segoe UI",sans-serif'
const CSS = `
.ebic-open,.ebic-bar button{box-sizing:border-box;min-width:44px;min-height:44px;margin:0;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78);color:#f3e6c8;font:600 14px/1.15 ${FONT};
  white-space:nowrap;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
:is(.ebic-open,.ebic-bar button):hover{border-color:#f3e6c8}
:is(.ebic-open,.ebic-bar button):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebic-open{position:absolute;z-index:2;right:max(14px,env(safe-area-inset-right,0px));bottom:calc(80px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:8px;padding:4px 13px 4px 11px}
.ebic-open svg{flex:none;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ebic-open[data-off]{visibility:hidden}
/* (upright, the prompts at a building's door take the whole width further down) */
@media (orientation:portrait) and (max-width:760px){.ebct-root>.ebic-open{bottom:calc(164px + env(safe-area-inset-bottom,0px))}}
/* in the Wardrobe: the corner its panel leaves free, beside it or above it (hero-outfit-wardrobe/styles.ts) */
.ebcs-studio>.ebic-open{right:auto;left:max(14px,env(safe-area-inset-left,0px));bottom:max(14px,env(safe-area-inset-bottom,0px))}
@media (orientation:portrait) and (max-width:760px){.ebcs-studio>.ebic-open{bottom:calc(min(50%,440px) + 12px)}}
/* not while something is built, defended, set out or played, nor behind the loading picture */
:is(.ebct-building,.ebct-defend,.ebct-manning,.ebcu-on,.ebem-on) .ebic-open,.ebct-root:has(.ebct-veil:not(.gone)) .ebic-open{display:none}
/* open: the picture, the bar and nothing else */
.ebic-on>:not(canvas,.ebic-layer),.ebic-on>:not(canvas,.ebic-layer) *,body:has(.ebcs-studio.ebic-on) .ebwo-root,body:has(.ebcs-studio.ebic-on) .ebwo-root *{visibility:hidden!important}
.ebic-layer{position:absolute;inset:0;z-index:6;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;outline:none}
.ebic-layer:active{cursor:grabbing}
.ebic-bar{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);box-sizing:border-box;display:flex;gap:6px;padding:6px;border:1px solid rgba(243,230,200,.28);border-radius:14px;background:rgba(14,12,10,.8);cursor:default;
  max-width:calc(100vw - 20px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px))}
.ebic-bar button{padding:4px 15px;border-color:transparent;background:none}
.ebic-bar button[aria-pressed=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebic-bar .ebic-done{margin-left:4px;border-color:rgba(243,230,200,.4)}
.ebic-tip{position:absolute;left:50%;top:max(12px,env(safe-area-inset-top,0px));transform:translateX(-50%);margin:0;padding:6px 14px;border-radius:14px;background:rgba(14,12,10,.62);color:#f3e6c8;font:400 13px/1.35 ${FONT};white-space:nowrap;pointer-events:none;transition:opacity .5s}
.ebic-tip.gone{opacity:0}
@media (max-width:360px){.ebic-bar button{padding:4px 9px;font-size:13px}}
@media (prefers-reduced-motion:reduce){.ebic-tip{transition:none}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebic-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
