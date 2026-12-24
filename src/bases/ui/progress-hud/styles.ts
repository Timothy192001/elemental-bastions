// The bar's own CSS (prefix ebph-), put into the page once.
const CSS = `
.ebph-root{position:fixed;z-index:4;top:0;left:0;right:0;box-sizing:border-box;display:flex;justify-content:center;pointer-events:none;
  padding:max(6px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) 0 max(8px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebph-root *{box-sizing:border-box}
.ebph-root[hidden],.ebph-root [hidden]{display:none}
.ebph-bar{display:flex;max-width:100%;height:46px;border:1px solid rgba(243,230,200,.16);border-radius:12px;background:rgba(20,17,14,.84)}
.ebph-root .ebph-cell{display:flex;align-items:center;gap:6px;min-width:0;margin:0;padding:0 11px;border:0;border-radius:0;background:none;color:inherit;font:inherit;text-align:left}
.ebph-root .ebph-cell+.ebph-cell{border-left:1px solid rgba(243,230,200,.12)}
.ebph-cell svg{flex:none;width:22px;height:22px;color:var(--c)}
.ebph-text{display:block;min-width:0}
.ebph-line{display:flex;align-items:center;gap:5px;font-size:15px;font-weight:600;line-height:18px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebph-label{display:block;overflow:hidden;font-size:11px;line-height:14px;white-space:nowrap;text-overflow:ellipsis;color:#c9bd9f}
.ebph-league .ebph-label{color:var(--c)}
.ebph-long{display:none}
.ebph-points{padding:0 5px;border-radius:8px;background:#ffd166;color:#14110e;font-size:12px;line-height:16px}
.ebph-root button.ebph-cell{pointer-events:auto;cursor:pointer;touch-action:manipulation}
.ebph-root button.ebph-cell:hover{background:rgba(243,230,200,.09)}
.ebph-root button.ebph-cell:focus-visible{outline:2px solid #f3e6c8;outline-offset:-2px;border-radius:8px}
@media (min-width:1100px){
  .ebph-root{padding-top:max(12px,env(safe-area-inset-top))}
  .ebph-bar{height:52px}
  .ebph-root .ebph-cell{gap:9px;padding:0 18px}
  .ebph-cell svg{width:26px;height:26px}
  .ebph-line{font-size:17px;line-height:21px}
  .ebph-label{font-size:12px;line-height:15px}
  .ebph-long{display:inline}
  .ebph-short{display:none}
}
@media (max-width:640px){
  .ebph-bar{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%;height:auto}
  .ebph-root .ebph-cell{height:44px;padding:0 8px}
  .ebph-root .ebph-cell:nth-child(4){border-left:0}
  .ebph-root .ebph-cell:nth-child(n+4){border-top:1px solid rgba(243,230,200,.12)}
}
@media (max-width:360px){
  .ebph-root .ebph-cell{gap:4px;padding:0 5px}
  .ebph-cell svg{width:18px;height:18px}
  .ebph-line{gap:3px;font-size:14px}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebph-css')) return
  const s = doc.createElement('style')
  s.id = 'ebph-css'
  s.textContent = CSS
  doc.head.append(s)
}
