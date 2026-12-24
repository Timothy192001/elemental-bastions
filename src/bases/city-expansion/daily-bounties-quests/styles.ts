// The bounty board's own CSS (prefix ebdb-), put into the page once.
const CSS = `
.ebdb-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;display:flex;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;background:rgba(12,10,8,.78);user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebdb-root[hidden]{display:none}
.ebdb-root *{box-sizing:border-box}
.ebdb-root p,.ebdb-root h2,.ebdb-root h3{margin:0}
.ebdb-board{width:100%;max-width:1040px;margin:auto;padding:clamp(10px,2.4vh,24px) clamp(12px,2vw,28px);border:1px solid #6d5335;border-radius:12px;
  background:repeating-linear-gradient(0deg,rgba(0,0,0,.22) 0 1px,transparent 1px 74px),#2a1f15;box-shadow:0 18px 60px rgba(0,0,0,.55)}
.ebdb-head{display:flex;align-items:center;gap:14px;margin-bottom:clamp(8px,2vh,18px)}
.ebdb-head div{flex:1;min-width:0}
.ebdb-root h2{font:600 clamp(20px,3.6vh,32px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebdb-time{font-size:14px;line-height:1.35;color:#d3c7ac;font-variant-numeric:tabular-nums}
.ebdb-root h3.ebdb-sub{margin:16px 0 8px;font-size:15px;font-weight:600;color:#d3c7ac}
.ebdb-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(8px,1.2vw,16px)}
.ebdb-card{display:flex;flex-direction:column;gap:6px;min-width:0;padding:clamp(10px,1.8vh,18px) clamp(10px,1.2vw,16px);border-radius:6px;color:#2b2015;background:#ead9b4;box-shadow:0 3px 10px rgba(0,0,0,.35)}
.ebdb-kind{font-size:13px;font-weight:600;color:#7a4a1c}
.ebdb-card h3{font:600 clamp(16px,1.7vw,21px)/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-wrap:balance}
.ebdb-note{flex:1;font-size:13px;line-height:1.35;color:#55452f}
.ebdb-count{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}
.ebdb-bar{flex:1;height:8px;border-radius:4px;overflow:hidden;background:rgba(43,32,21,.2)}
.ebdb-bar i{display:block;height:100%;border-radius:4px;background:#9a4d17;transform-origin:0 50%;transition:transform .25s}
.ebdb-pay{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:14px;font-weight:600}
.ebdb-pay span{display:inline-flex;align-items:center;gap:5px}
.ebdb-pay svg{width:18px;height:18px;flex:none}
.ebdb-root button{min-height:44px;border-radius:8px;font:600 16px/1.1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebdb-close{padding:0 18px;border:1px solid rgba(243,230,200,.4);background:transparent;color:inherit}
.ebdb-claim{width:100%;margin-top:4px;border:0;background:#8a3d10;color:#fff6e2}
.ebdb-claim:hover{background:#a24a16}
.ebdb-root .ebdb-claim[aria-disabled=true]{background:rgba(43,32,21,.13);color:#55452f;cursor:default}
.ebdb-card[data-state=claimed]{background:#cdbd99}
.ebdb-say{min-height:1.4em;margin-top:clamp(6px,1.4vh,12px)!important;font-size:15px;line-height:1.4;color:#ffd98a}
.ebdb-root button:focus-visible{outline:3px solid #ffd98a;outline-offset:2px}
@media (max-width:640px){
  .ebdb-list{grid-template-columns:minmax(0,1fr)}
}
@media (max-height:480px){
  .ebdb-card{gap:4px}
  .ebdb-note{font-size:12px}
}
.ebdb-still *{transition:none!important}
@media (prefers-reduced-motion:reduce){.ebdb-root *{transition:none!important}}
`

export function addBountyStyles(doc: Document): void {
  if (doc.getElementById('ebdb-css')) return
  const s = doc.createElement('style')
  s.id = 'ebdb-css'
  s.textContent = CSS
  doc.head.append(s)
}
