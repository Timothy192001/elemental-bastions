// The War Room's Cannons page (prefix ebwu-). It lies inside the War Room's own panel (ebwr-) and wears its buttons.
const CSS = `
.ebwr-root .ebwu-tab{white-space:nowrap}
.ebwr-root.ebwu-on .ebwr-body{display:none}
.ebwr-root.ebwu-on .ebwr-tabs [role=tab][aria-selected=true]{border-color:rgba(243,230,200,.28);background:transparent}
.ebwu-page{flex:1 1 0;min-height:0;width:100%;max-width:1080px;margin:0 auto;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 10px}
.ebwu-top{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 18px}
.ebwr-root .ebwu-top p{font-weight:600;color:#f3e6c8;font-variant-numeric:tabular-nums}
.ebwr-root .ebwu-say{min-height:1.4em;margin:2px 0 clamp(6px,1.6vh,14px)}
.ebwu-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(8px,1.2vw,14px);margin:0;padding:0;list-style:none}
.ebwu-cards li{display:flex;flex-direction:column;gap:5px;padding:10px 12px 12px;border:1px solid rgba(243,230,200,.16);border-radius:12px;background:color-mix(in srgb,var(--c) 9%,#1b1713)}
.ebwu-cards h4{margin:0;font:600 1.06em/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebwu-tier{display:flex;align-items:center;gap:8px;color:#d9ceb4}
.ebwu-pips{display:inline-flex;gap:4px}
.ebwu-pips i{width:9px;height:9px;border:1px solid #f3e6c8;transform:rotate(45deg) scale(.8)}
.ebwu-pips i.on{background:color-mix(in srgb,var(--c) 45%,#f3e6c8)}
.ebwu-cards dl{display:grid;gap:3px;margin:2px 0 6px}
.ebwu-cards dl div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 8px}
.ebwu-cards dt{color:#d9ceb4}
.ebwu-cards dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebwu-cards dd b{color:#b9e59a;font-weight:600}
.ebwr-root .ebwu-cards button{margin-top:auto;width:100%;padding:4px 8px;border-color:var(--c);background:color-mix(in srgb,var(--c) 40%,#1b1713)}
.ebwr-root .ebwu-cards button[aria-disabled=true]{border-color:rgba(243,230,200,.2);background:transparent;color:#cbbf9f;cursor:default}
@media (max-width:700px) and (orientation:portrait){
  .ebwu-cards{grid-template-columns:minmax(0,1fr)}
  .ebwr-root .ebwu-tab{padding:0 6px}
}
@media (max-width:1000px) and (orientation:landscape){
  .ebwr-root:has(.ebwu-tab) .ebwr-head{gap:6px 8px}
  .ebwr-root:has(.ebwu-tab) .ebwr-tabs button{padding:0 9px}
  .ebwr-root:has(.ebwu-tab) .ebwr-tabs{gap:5px}
  .ebwu-cards li{padding:8px 10px}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebwu-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
