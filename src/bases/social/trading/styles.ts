// The trade screen's own CSS (prefix ebtd-), put into the page once.
const CSS = `
.ebtd-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(8px,2vh,18px);overflow:hidden;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;background:#14110e;font:15px/1.35 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebtd-root *{box-sizing:border-box}
.ebtd-root[hidden]{display:none}
.ebtd-root p,.ebtd-root h2,.ebtd-root h3{margin:0}
.ebtd-head,.ebtd-body,.ebtd-foot{width:100%;max-width:1100px;margin:0 auto}
.ebtd-head,.ebtd-foot{flex:none;display:flex;align-items:center;gap:12px;min-height:44px}
.ebtd-root h2{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 clamp(20px,3.4vh,32px)/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtd-root h2 span{margin-left:10px;font:500 14px/1 "Avenir Next","Segoe UI",sans-serif;color:#b9ad93}
.ebtd-root h3{display:flex;justify-content:space-between;gap:8px;font-size:15px;font-weight:600;color:#d3c7ac}
.ebtd-root h3 span{color:#e5b85c;font-variant-numeric:tabular-nums}
.ebtd-body{flex:1;min-height:0;display:grid;gap:clamp(10px,1.6vw,22px);grid-template-columns:repeat(3,minmax(0,1fr))}
.ebtd-review{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.15fr)}
.ebtd-col{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}
.ebtd-list{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:8px;border:1px solid rgba(243,230,200,.2);border-radius:10px;background:#1b1713}
.ebtd-empty{margin:auto!important;padding:8px;color:#b9ad93;text-align:center;text-wrap:balance}
.ebtd-root .ebtd-look,.ebtd-res{flex:none;display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:5px 10px;border:1px solid transparent;border-radius:8px;background:#28221b;color:inherit;font:inherit;text-align:left}
.ebtd-root button.ebtd-look{cursor:pointer;touch-action:manipulation}
.ebtd-root button.ebtd-look:hover:not(:disabled){border-color:#e5b85c}
.ebtd-root button.ebtd-look:disabled{opacity:.55;cursor:default}
.ebtd-chip{flex:none;width:24px;height:24px;border-radius:50%;border:1px solid rgba(243,230,200,.4)}
.ebtd-words{flex:1;min-width:0}
.ebtd-words b,.ebtd-words small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebtd-words b{font-weight:600}
.ebtd-words small{font-size:13px;color:#c3b799}
.ebtd-mark{flex:none;font-size:20px;color:#e5b85c}
.ebtd-check{gap:10px;overflow-y:auto;touch-action:pan-y;font-size:14px;color:#d3c7ac}
.ebtd-root .ebtd-warn{padding:8px 12px;border-radius:8px;background:#5a1f14;color:#ffe3d6;font-weight:600}
.ebtd-tick{display:flex;align-items:center;gap:10px;min-height:44px;color:#f3e6c8;cursor:pointer}
.ebtd-tick input{flex:none;width:24px;height:24px;margin:0;accent-color:#e5b85c}
.ebtd-say{flex:1;min-width:0;color:#d3c7ac}
.ebtd-root .ebtd-main,.ebtd-root .ebtd-quiet,.ebtd-root .ebtd-step{flex:none;min-height:44px;padding:0 20px;border:1px solid #e5b85c;border-radius:10px;background:#e5b85c;color:#14110e;font:600 16px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebtd-root .ebtd-main{min-width:176px;font-variant-numeric:tabular-nums}
.ebtd-root .ebtd-quiet,.ebtd-root .ebtd-step{border-color:rgba(243,230,200,.35);background:transparent;color:inherit}
.ebtd-root .ebtd-step{min-width:44px;padding:0}
.ebtd-root button:disabled{opacity:.5;cursor:default}
.ebtd-root :focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebtd-end{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
.ebtd-over{grid-column:1/-1;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
.ebtd-over:only-child{align-self:center;grid-row:1/-1}
.ebtd-over h3{font:600 clamp(20px,4vh,30px)/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:#f3e6c8}
@media (orientation:portrait){
  .ebtd-root h2{font-size:18px}
  .ebtd-root h2 span{display:block;margin:4px 0 0}
  .ebtd-body{display:flex;flex-direction:column}
  .ebtd-body .ebtd-col{flex:1}
  .ebtd-check{flex:none!important}
  .ebtd-foot{flex-wrap:wrap}
  .ebtd-say{flex:1 0 100%}
  .ebtd-root .ebtd-main{flex:1}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebtd-css')) return
  const s = doc.createElement('style')
  s.id = 'ebtd-css'
  s.textContent = CSS
  doc.head.append(s)
}
