// Fast travel's own CSS, prefix `ebft-`. The button lies over the folded map's, beside the minimap (`--ebcx-size`) or the
// city's dial (`--ebnv-dial`): in the navigation's own layer, so it is gone whenever that is.
const CSS = `
.ebnv-hud .ebft-open{position:absolute;top:0;right:calc(var(--ebcx-size,var(--ebnv-dial)) + 4px);display:grid;place-items:center;width:44px;height:44px;padding:0;pointer-events:auto;
  border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78);-webkit-tap-highlight-color:transparent}
.ebnv-hud .ebft-open:hover{border-color:#f3e6c8}
.ebft-open svg,.ebft-stops svg,.ebft-pin svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ebft-open svg{width:22px;height:22px}
.ebft-pin{position:absolute;z-index:1;left:50%;top:50%;display:grid;place-items:center;box-sizing:border-box;width:17px;height:17px;margin:-8.5px 0 0 -8.5px;border:1px solid rgba(243,230,200,.6);border-radius:50%;background:rgba(12,14,20,.92);color:#fff;pointer-events:none}
.ebft-pin[hidden]{display:none}
.ebft-pin svg{width:11px;height:11px;stroke-width:2.8}
.ebft-layer{position:absolute;inset:0;z-index:23;display:grid;place-items:center;background:rgba(8,7,6,.6);outline:none;
  padding:max(8px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))}
.ebft-sheet{box-sizing:border-box;width:min(560px,100%);max-height:100%;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px 14px;border:1px solid rgba(243,230,200,.35);border-top:2px solid var(--c,#e2b84a);border-radius:14px;
  background:linear-gradient(160deg,#25221d,#15130f);box-shadow:0 12px 44px rgba(0,0,0,.6)}
.ebft-sheet header{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.ebft-sheet h2{flex:1;margin:0;font:600 21px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebft-sheet button{box-sizing:border-box;min-width:44px;min-height:44px;margin:0;padding:4px 14px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:rgba(243,230,200,.07);color:inherit;font:600 14px/1.2 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebft-sheet button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebft-stops{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ebft-sheet .ebft-stops button{display:flex;align-items:center;gap:11px;min-height:54px;text-align:left}
.ebft-stops svg{flex:none;width:23px;height:23px;color:var(--c,#e2b84a)}
.ebft-stops span{flex:1;min-width:0}
.ebft-stops small{flex:none;font:500 13px/1 "Avenir Next","Segoe UI",sans-serif;color:#d8ccae;font-variant-numeric:tabular-nums}
.ebft-sheet button[aria-disabled=true]{opacity:.55;cursor:default}
@media (hover:hover){.ebft-sheet button:not([aria-disabled=true]):hover{border-color:#f3e6c8}}
@media (max-width:480px){.ebft-stops{grid-template-columns:1fr}}
.ebft-veil{position:absolute;inset:0;z-index:24;display:grid;place-items:center;background:#0b0908;opacity:0;transition:opacity var(--t,.28s) ease-in-out;touch-action:none;
  font:600 clamp(22px,4vw,34px)/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.03em;text-align:center}
.ebft-veil.ebft-dark{opacity:1}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addTravelStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebft-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
