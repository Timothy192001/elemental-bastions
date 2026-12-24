// The shop's own CSS (prefix ebmk-), put into the page once.
const CSS = `
.ebmk-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);
  padding:max(8px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.1vw,15px)/1.35 "Avenir Next","Segoe UI",sans-serif;
  background:linear-gradient(color-mix(in srgb,var(--c) 14%,#14110e),#14110e 60%);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebmk-root *{box-sizing:border-box}
.ebmk-root[hidden],.ebmk-root [hidden]{display:none}
.ebmk-top,.ebmk-tabs,.ebmk-main,.ebmk-say{width:100%;max-width:1080px;margin:0 auto}
.ebmk-top{display:flex;flex:none;align-items:center;gap:6px 16px}
.ebmk-top h2{margin:0 auto 0 0;font:600 clamp(20px,3.2vh,30px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebmk-purse{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:2px 16px;font-variant-numeric:tabular-nums}
.ebmk-purse b{font-size:1.12em}
.ebmk-purse span{color:#d3c7ac;white-space:nowrap}
.ebmk-purse b{color:#f3e6c8}
.ebmk-root button{min-height:44px;min-width:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:transparent;color:inherit;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebmk-root button:hover{border-color:#f3e6c8}
.ebmk-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmk-root button[aria-selected=true],.ebmk-root button[aria-pressed=true],.ebmk-root .ebmk-do{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebmk-root button[aria-disabled=true]{border:1px dashed rgba(243,230,200,.3);background:transparent;color:#b9ad93;cursor:default}
.ebmk-tabs{display:flex;flex:none;gap:6px}
.ebmk-main{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 8px}
.ebmk-main:focus-visible{outline:none}
.ebmk-bar{display:flex;align-items:center;justify-content:space-between;gap:6px 16px;margin-bottom:10px}
.ebmk-bar p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebmk-many{display:flex;flex:none;gap:4px}
.ebmk-many button{padding:4px 10px}
.ebmk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px}
.ebmk-card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:start;align-content:space-between;padding:11px 13px;border-radius:12px;background:#1f1a15}
.ebmk-card.on{background:color-mix(in srgb,var(--c) 20%,#1f1a15)}
.ebmk-icon{width:34px;height:34px;fill:none;stroke:var(--c);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.ebmk-dot{width:34px;height:34px;border-radius:50%}
.ebmk-card h3{margin:0;font-size:1.08em;font-weight:600;line-height:1.25}
.ebmk-card p{margin:2px 0 0;color:#d3c7ac;text-wrap:pretty}
.ebmk-have{color:#d3c7ac;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebmk-pay{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px}
.ebmk-pay span{font-weight:600;font-variant-numeric:tabular-nums}
.ebmk-pay small{display:block;font-size:12px;font-weight:400;color:#d3c7ac}
.ebmk-pay small.no{color:#ffb59a}
.ebmk-pay button{flex:none;min-width:92px}
.ebmk-say{flex:none;min-height:1.35em;text-align:center;font-weight:600}
@media (max-height:500px){
  .ebmk-root{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;gap:6px 14px}
  .ebmk-top{grid-column:1/-1}
  .ebmk-tabs{flex-direction:column;overflow:auto}
  .ebmk-tabs button{text-align:left}
  .ebmk-say{grid-column:1/-1}
  .ebmk-grid{gap:8px;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))}
  .ebmk-bar{margin-bottom:6px}
}
@media (max-width:640px) and (min-height:501px){
  .ebmk-top{flex-wrap:wrap}
  .ebmk-purse{order:1;width:100%;justify-content:flex-start}
  .ebmk-tabs{gap:4px}
  .ebmk-tabs button{flex:1 1 auto;padding:4px 6px;font-size:13px}
  .ebmk-bar{flex-direction:column;align-items:stretch}
  .ebmk-many button{flex:1}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebmk-css')) return
  const s = doc.createElement('style')
  s.id = 'ebmk-css'
  s.textContent = CSS
  doc.head.append(s)
}
