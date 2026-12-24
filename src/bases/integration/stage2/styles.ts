// The base screen's own CSS (prefix ebst-), put into the page once.
const CSS = `
.ebst-root{position:fixed;inset:0;z-index:39;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);
  padding:max(6px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.2vw,16px)/1.35 "Avenir Next","Segoe UI",sans-serif;background:linear-gradient(color-mix(in srgb,var(--c) 14%,#14110e),#14110e 60%);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebst-root *{box-sizing:border-box}
.ebst-root [hidden],.ebst-root[hidden]{display:none}
.ebst-root .ebph-root{position:static;flex:none;padding:0}
.ebst-top,.ebst-main{width:100%;max-width:1160px;margin:0 auto}
.ebst-top{display:flex;flex:none;flex-wrap:wrap;align-items:center;gap:6px 14px}
.ebst-top h2,.ebst-main h3{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15}
.ebst-top h2{font-size:clamp(19px,3vh,30px)}
.ebst-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-right:auto}
.ebst-root button:not(.ebph-cell){min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:transparent;color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebst-root .ebst-tabs button[aria-selected=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebst-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebst-root button:disabled{opacity:.62;border-style:dashed;cursor:default}
.ebst-root .ebst-do:enabled{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebst-root button:hover:enabled{border-color:#f3e6c8}
.ebst-say{width:100%;max-width:1160px;flex:none;margin:0 auto;padding:8px 12px;border-left:3px solid var(--c);border-radius:4px;background:#241e18;color:#f3e6c8;text-wrap:pretty}
.ebst-say:empty{display:none}
.ebst-main{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 10px}
.ebst-main:focus-visible{outline:none}
.ebst-main>p{margin:0 0 10px;color:#d3c7ac;text-wrap:pretty}
.ebst-main h3{font-size:clamp(16px,1.7vw,21px)}
.ebst-main h3+.ebst-grid{margin-top:8px}
.ebst-group{margin:0 0 16px}
.ebst-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 14px;margin-bottom:8px}
.ebst-grid.three .ebst-bar{flex-wrap:nowrap;min-height:48px}
.ebst-grid.three .ebst-bar button{flex:none}
.ebst-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:10px}
.ebst-grid.places{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
@media (min-width:700px){.ebst-grid.places{grid-template-columns:1fr 1fr}}
.ebst-grid.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}
.ebst-grid.three{grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));align-items:start}
.ebst-card{display:flex;flex-direction:column;gap:5px;min-width:0;padding:11px 13px;border-radius:12px;background:#1f1a15}
.ebst-card.on{background:color-mix(in srgb,var(--c) 20%,#1f1a15)}
.ebst-card b{font-size:1.06em}
.ebst-card p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebst-card .ebst-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:auto;padding-top:4px}
.ebst-row span{font-weight:600;font-variant-numeric:tabular-nums}
.ebst-dot{display:inline-block;flex:none;width:14px;height:14px;margin-right:7px;border-radius:50%;vertical-align:-2px}
.ebst-root button.ebst-place{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-height:clamp(118px,28vh,240px);padding:14px 16px;border-color:color-mix(in srgb,var(--c) 45%,transparent);background:linear-gradient(color-mix(in srgb,var(--c) 20%,#1f1a15),#1f1a15);text-align:left}
.ebst-place strong{font:600 clamp(18px,1.9vw,24px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebst-place span{color:#d3c7ac;font-weight:400;line-height:1.3}
.ebst-place em{margin-top:auto;font-style:normal;font-weight:600}
.ebst-meter{height:8px;border-radius:4px;background:#3a332b;overflow:hidden}
.ebst-meter i{display:block;height:100%;background:var(--c)}
@media (max-height:500px){
  .ebst-top h2{display:none}
  .ebst-root button.ebst-place{min-height:104px;padding:10px 14px}
  .ebst-grid{gap:8px}
}
@media (max-width:640px){.ebst-top h2{width:100%}.ebst-root .ebst-tabs button{padding:4px 10px}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebst-css')) return
  const s = doc.createElement('style')
  s.id = 'ebst-css'
  s.textContent = CSS
  doc.head.append(s)
}
