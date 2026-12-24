// The Forge panel's CSS (prefix ebfd-), put into the page once.
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const CSS = `
.ebfd-root{position:fixed;top:0;right:0;bottom:0;z-index:40;width:min(440px,54vw);display:flex;flex-direction:column;gap:clamp(5px,1.3vh,12px);overflow:hidden;
  padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) 16px;
  color:#f1e4c8;font:14px/1.3 "Avenir Next","Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  background:linear-gradient(90deg,rgba(20,15,12,.86),rgba(20,15,12,.95) 14%);border-left:1px solid color-mix(in srgb,var(--ebfd-c) 55%,#3a2b20);box-shadow:-18px 0 40px rgba(0,0,0,.35)}
.ebfd-root,.ebfd-root *{box-sizing:border-box}
.ebfd-root[hidden]{display:none}
.ebfd-root h2,.ebfd-root h3,.ebfd-root p{margin:0}
.ebfd-root button{font-family:inherit;color:inherit;cursor:pointer;touch-action:manipulation;min-height:44px;min-width:44px;border-radius:8px;border:1px solid rgba(241,228,200,.2);background:#241c17}
.ebfd-root button:focus-visible{outline:2px solid #f1e4c8;outline-offset:2px}
.ebfd-root button:disabled{cursor:default;color:#a99c84}
.ebfd-head{flex:none;display:flex;align-items:center;gap:10px}
.ebfd-head h2{flex:1;font:600 clamp(18px,2.8vh,25px)/1.1 ${SERIF}}
.ebfd-head h2 small{display:block;font:400 12px/1.3 "Avenir Next","Segoe UI",system-ui,sans-serif;color:#cbbd9f}
.ebfd-purse{display:grid;justify-items:end;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.25}
.ebfd-gold{color:#f0c65a}
.ebfd-essence{color:#b9a7ff}
.ebfd-root .ebfd-close{background:transparent;padding:0 12px;font-weight:600}
.ebfd-tabs{flex:none;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ebfd-root .ebfd-tab{font-weight:600;color:#cbbd9f}
.ebfd-root .ebfd-tab[aria-selected=true]{color:#f1e4c8;border-color:var(--ebfd-c);background:color-mix(in srgb,var(--ebfd-c) 28%,#241c17)}
.ebfd-pieces{flex:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebfd-root .ebfd-piece{display:grid;align-content:center;justify-items:start;gap:4px;padding:6px 8px;text-align:left;font-size:13px;line-height:1.15}
.ebfd-root .ebfd-piece[aria-pressed=true]{border-color:var(--ebfd-c);box-shadow:inset 0 0 0 1px var(--ebfd-c);background:color-mix(in srgb,var(--ebfd-c) 16%,#241c17)}
.ebfd-pips{display:flex;gap:3px}
.ebfd-pips i{width:12px;height:4px;border-radius:2px;background:rgba(241,228,200,.2)}
.ebfd-pips i.on{background:var(--ebfd-c)}
.ebfd-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;align-content:start;gap:clamp(5px,1.2vh,12px)}
.ebfd-title{display:flex;align-items:center;gap:8px}
.ebfd-title>div:first-child{flex:1;min-width:0}
.ebfd-title h3{font:600 clamp(17px,2.4vh,22px)/1.15 ${SERIF}}
.ebfd-title p,.ebfd-lore{font-size:13px;color:#cbbd9f}
.ebfd-title b{color:var(--ebfd-c)}
.ebfd-look{flex:none;display:flex}
.ebfd-root .ebfd-look button{padding:0 11px;font-size:13px;border-radius:0}
.ebfd-root .ebfd-look button:first-child{border-radius:8px 0 0 8px}
.ebfd-root .ebfd-look button:last-child{border-radius:0 8px 8px 0;border-left:0}
.ebfd-root .ebfd-look button[aria-pressed=true]{background:color-mix(in srgb,var(--ebfd-c) 34%,#241c17)}
.ebfd-stats{display:grid;grid-template-columns:1fr 1fr;gap:3px 16px;font-variant-numeric:tabular-nums}
.ebfd-stats div{display:flex;justify-content:space-between;border-bottom:1px solid rgba(241,228,200,.1);padding:2px 0}
.ebfd-stats .up{color:#9be27a}
.ebfd-stats .down{color:#ff9a7a}
.ebfd-designs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.ebfd-root .ebfd-design{padding:2px;font-size:13px}
.ebfd-root .ebfd-design[aria-pressed=true]{border-color:var(--ebfd-c);background:color-mix(in srgb,var(--ebfd-c) 28%,#241c17)}
.ebfd-foot{flex:none;display:flex;gap:7px}
.ebfd-root .ebfd-foot button{flex:1;min-height:50px;padding:4px 10px;font-size:15px;font-weight:600;line-height:1.25}
.ebfd-foot span{display:block;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.ebfd-foot .short{color:#ff9a7a}
.ebfd-root .ebfd-forge:not(:disabled){border-color:#ff9a4a;background:linear-gradient(#a8451a,#7a2c10)}
.ebfd-root .ebfd-foot button:active:not(:disabled){transform:scale(.985)}
.ebfd-root .ebfd-reshape{flex:.62}
.ebfd-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (max-height:480px){.ebfd-lore{display:none}.ebfd-head h2 small{display:none}.ebfd-root{padding-top:max(6px,env(safe-area-inset-top));padding-bottom:max(6px,env(safe-area-inset-bottom))}.ebfd-title h3{font-size:16px}.ebfd-stats{gap:0 14px;font-size:13px}.ebfd-stats div{padding:1px 0}.ebfd-root .ebfd-foot button{min-height:46px}}
@media (orientation:portrait){.ebfd-root{top:auto;left:0;width:auto;height:min(58vh,520px);border-left:0;border-top:1px solid color-mix(in srgb,var(--ebfd-c) 55%,#3a2b20);padding-left:max(14px,env(safe-area-inset-left));background:rgba(20,15,12,.95)}}
`

export function addStyles(): void {
  if (document.getElementById('ebfd-css')) return
  const s = document.createElement('style')
  s.id = 'ebfd-css'
  s.textContent = CSS
  document.head.append(s)
}
