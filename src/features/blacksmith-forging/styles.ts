// The forging screen's own CSS, prefix `ebfo-`, and its button on the Blacksmith's screen.
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const CSS = `
.ebbs-root .ebfo-door{flex:none;padding:0 16px;font-size:15px;font-weight:600;border-color:#c98a35;background:#5a3413}
@media (max-width:560px) and (orientation:portrait){.ebbs-head:has(.ebfo-door){flex-wrap:wrap}.ebbs-root .ebfo-door{order:9;width:100%}}
.ebfo-root{position:fixed;inset:0;z-index:41;display:flex;flex-direction:column;gap:clamp(6px,1.6vh,14px);overflow:hidden;
  padding:max(8px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;background:#14110e;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebfo-root *{box-sizing:border-box}
.ebfo-root [hidden],.ebfo-root[hidden]{display:none!important}
.ebfo-root :is(h2,h3,p){margin:0}
.ebfo-root button{min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:#1b1713;color:inherit;font-family:inherit;font-size:15px;font-weight:600;line-height:1.15;cursor:pointer;touch-action:manipulation}
.ebfo-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebfo-root button:disabled{opacity:.5;cursor:default}
.ebfo-root button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebfo-root .ebfo-go{min-height:52px;border-color:#e2a04a;background:#7a4312;font-size:17px}
.ebfo-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;max-width:900px;margin:0 auto}
.ebfo-head h2{font:600 clamp(19px,3vh,28px)/1.1 ${SERIF}}
.ebfo-head small{display:block;margin-top:2px;font-size:12.5px;color:#d3c7ac;overflow-wrap:anywhere}
.ebfo-pick,.ebfo-end{flex:1;min-height:0;display:flex;flex-direction:column;gap:clamp(8px,2vh,16px);width:100%;max-width:900px;margin:0 auto;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y}
.ebfo-cards{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ebfo-root .ebfo-card{display:grid;gap:4px;align-content:start;padding:10px 14px;text-align:left}
.ebfo-card b{font:600 19px/1.15 ${SERIF}}
.ebfo-card :is(small,em){font:400 13px/1.3 "Avenir Next","Segoe UI",sans-serif;color:#d3c7ac}
.ebfo-pips{display:flex;gap:4px}
.ebfo-pips i{width:22px;height:6px;border-radius:3px;background:rgba(243,230,200,.16)}
.ebfo-pips i.can{background:none;box-shadow:inset 0 0 0 1.5px rgba(243,230,200,.55)}
.ebfo-pips i.on{background:#f0b24e}
.ebfo-stats{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ebfo-note{color:#d3c7ac;text-wrap:pretty}
.ebfo-pick .ebfo-go{margin-top:auto}
.ebfo-work{flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;touch-action:none;cursor:pointer}
.ebfo-view{position:relative;flex:1;min-height:0;border-radius:12px;overflow:hidden}
.ebfo-view canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ebfo-bar{flex:none;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;width:100%;max-width:900px;margin:0 auto}
.ebfo-bar .ebfo-go{min-width:180px;grid-column:2}
.ebfo-say{min-height:38px;display:grid;align-content:center;font-size:14.5px;font-weight:600;text-wrap:balance}
.ebfo-marks{display:flex;align-items:flex-end;justify-content:flex-end;gap:5px;height:26px}
.ebfo-marks i{width:12px;height:5px;border-radius:3px;background:rgba(243,230,200,.2)}
.ebfo-marks i:is(:nth-child(1),:nth-child(6)){margin-right:7px}
.ebfo-marks .miss{background:#c4553c}
.ebfo-marks .rough{height:11px;background:#b98a55}
.ebfo-marks .good{height:18px;background:#e2b84a}
.ebfo-marks .perfect{height:26px;background:#fff1c4}
.ebfo-end{align-items:center;justify-content:center;text-align:center}
.ebfo-end h3{font:600 clamp(28px,7vh,44px)/1.05 ${SERIF};color:#ffd97a}
.ebfo-end p{max-width:46ch;font-size:16px;text-wrap:pretty}
.ebfo-end p.bad{color:#ffb39a}
.ebfo-end div{display:flex;gap:10px}
@media (max-width:560px) and (orientation:portrait){
  .ebfo-cards{grid-template-columns:1fr}
  .ebfo-bar{grid-template-columns:1fr;gap:8px}
  .ebfo-bar .ebfo-go{grid-column:1;min-height:64px;order:3}
  .ebfo-say{text-align:center}
  .ebfo-marks{justify-content:center;order:2}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebfo-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
