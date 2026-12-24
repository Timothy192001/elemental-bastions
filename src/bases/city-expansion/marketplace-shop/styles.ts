// The shop's own CSS (prefix ebms-), put into the page once.
const CSS = `
.ebms-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);
  padding:max(8px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.1vw,15px)/1.35 "Avenir Next","Segoe UI",sans-serif;
  background:linear-gradient(color-mix(in srgb,var(--c) 14%,#14110e),#14110e 60%);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebms-root *{box-sizing:border-box}
.ebms-root[hidden],.ebms-root [hidden]{display:none}
.ebms-top,.ebms-tabs,.ebms-main,.ebms-say{width:100%;max-width:1080px;margin:0 auto}
.ebms-top{display:flex;flex:none;align-items:center;gap:6px 16px}
.ebms-top h2{margin:0 auto 0 0;font:600 clamp(20px,3.2vh,30px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebms-purse{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:2px 16px;font-variant-numeric:tabular-nums}
.ebms-purse b{font-size:1.12em}
.ebms-purse span{color:#d3c7ac;white-space:nowrap}
.ebms-purse b{color:#f3e6c8}
.ebms-root button{min-height:44px;min-width:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:transparent;color:inherit;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebms-root button:hover{border-color:#f3e6c8}
.ebms-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebms-root button[aria-selected=true],.ebms-root button[aria-pressed=true],.ebms-root .ebms-do{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebms-root button[aria-disabled=true]{border:1px dashed rgba(243,230,200,.3);background:transparent;color:#b9ad93;cursor:default}
.ebms-tabs{display:flex;flex:none;gap:6px}
.ebms-main{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 8px}
.ebms-main:focus-visible{outline:none}
.ebms-bar{display:flex;align-items:center;justify-content:space-between;gap:6px 16px;margin-bottom:10px}
.ebms-bar p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebms-many{display:flex;flex:none;gap:4px}
.ebms-many button{padding:4px 10px}
.ebms-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px}
.ebms-card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:start;align-content:space-between;padding:11px 13px;border-radius:12px;background:#1f1a15}
.ebms-card.on{background:color-mix(in srgb,var(--c) 20%,#1f1a15)}
.ebms-icon{width:34px;height:34px;fill:none;stroke:var(--c);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.ebms-dot{width:34px;height:34px;border-radius:50%}
.ebms-card h3{margin:0;font-size:1.08em;font-weight:600;line-height:1.25}
.ebms-card p{margin:2px 0 0;color:#d3c7ac;text-wrap:pretty}
.ebms-have{color:#d3c7ac;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebms-pay{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px}
.ebms-pay span{font-weight:600;font-variant-numeric:tabular-nums}
.ebms-pay small{display:block;font-size:12px;font-weight:400;color:#d3c7ac}
.ebms-pay small.no{color:#ffb59a}
.ebms-pay button{flex:none;min-width:92px}
.ebms-say{flex:none;min-height:1.35em;text-align:center;font-weight:600}
@media (max-height:500px){
  .ebms-root{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;gap:6px 14px}
  .ebms-top{grid-column:1/-1}
  .ebms-tabs{flex-direction:column;overflow:auto}
  .ebms-tabs button{text-align:left}
  .ebms-say{grid-column:1/-1}
  .ebms-grid{gap:8px;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))}
  .ebms-bar{margin-bottom:6px}
}
@media (max-width:640px) and (min-height:501px){
  .ebms-top{flex-wrap:wrap}
  .ebms-purse{order:1;width:100%;justify-content:flex-start}
  .ebms-tabs{gap:4px}
  .ebms-tabs button{flex:1 1 auto;padding:4px 6px;font-size:13px}
  .ebms-bar{flex-direction:column;align-items:stretch}
  .ebms-many button{flex:1}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebms-css')) return
  const s = doc.createElement('style')
  s.id = 'ebms-css'
  s.textContent = CSS
  doc.head.append(s)
}
