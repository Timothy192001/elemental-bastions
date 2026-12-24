// The Blacksmith's own CSS (prefix ebbs-), put into the page once.
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const CSS = `
.ebbs-root{position:fixed;inset:0;z-index:40;display:flex;flex-direction:column;gap:clamp(6px,1.6vh,16px);overflow:hidden;
  padding:max(8px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  background:radial-gradient(70% 80% at 80% 100%,color-mix(in srgb,var(--ebbs-c) 16%,transparent),transparent 70%),#14110e}
.ebbs-root,.ebbs-root *{box-sizing:border-box}
.ebbs-root[hidden]{display:none}
.ebbs-head,.ebbs-tabs,.ebbs-body{width:100%;max-width:1160px;margin:0 auto}
.ebbs-root h2,.ebbs-root h3,.ebbs-root p{margin:0}
.ebbs-root button{font-family:inherit;color:inherit;cursor:pointer;touch-action:manipulation;min-height:44px;border-radius:10px;border:1px solid rgba(243,230,200,.22);background:#1b1713}
.ebbs-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebbs-root button:disabled{cursor:default}
.ebbs-head{flex:none;display:flex;align-items:center;gap:12px}
.ebbs-crest{color:var(--ebbs-c);line-height:0}
.ebbs-crest svg{width:36px;height:36px}
.ebbs-title{flex:1;min-width:0}
.ebbs-title h2{font:600 clamp(19px,3vh,30px)/1.1 ${SERIF}}
.ebbs-title span{font-size:13px;color:#d3c7ac}
.ebbs-purse{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:2px 14px;font-weight:600;font-variant-numeric:tabular-nums}
.ebbs-gold{color:#f0c65a}
.ebbs-essence{color:#b9a7ff}
.ebbs-root .ebbs-close{padding:0 16px;font-size:15px;font-weight:600;background:transparent}
.ebbs-tabs{flex:none;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.ebbs-root .ebbs-tab{font-size:15px;font-weight:600;color:#d3c7ac}
.ebbs-root .ebbs-tab[aria-selected=true]{background:color-mix(in srgb,var(--ebbs-c) 26%,#1b1713);border-color:var(--ebbs-c);color:#f3e6c8}
.ebbs-body{flex:1;min-height:0;max-height:430px;display:grid;grid-template-columns:minmax(190px,1fr) minmax(0,3fr);gap:clamp(10px,1.6vw,24px)}
.ebbs-cards{display:grid;grid-auto-rows:minmax(0,1fr);gap:8px;min-height:0;max-height:420px}
.ebbs-root .ebbs-card{display:flex;align-items:center;gap:10px;padding:6px 12px;text-align:left;min-width:0}
.ebbs-card svg{flex:none;width:clamp(28px,3vw,42px);color:var(--ebbs-c)}
.ebbs-root .ebbs-card[aria-pressed=true]{border-color:var(--ebbs-c);box-shadow:inset 0 0 0 1px var(--ebbs-c);background:color-mix(in srgb,var(--ebbs-c) 16%,#1b1713)}
.ebbs-words{display:grid;gap:2px;min-width:0}
.ebbs-words b{font:600 clamp(14px,1.4vw,18px)/1.15 ${SERIF}}
.ebbs-words small{font-size:12px;color:#d3c7ac}
.ebbs-pips{display:flex;gap:3px;padding-top:2px}
.ebbs-pips i{width:14px;height:4px;border-radius:2px;background:rgba(243,230,200,.2)}
.ebbs-pips i.on{background:var(--ebbs-c)}
.ebbs-detail{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:8px clamp(12px,2vw,28px);min-height:0}
.ebbs-left,.ebbs-stats{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.ebbs-left{display:flex;flex-direction:column;gap:clamp(6px,2vh,20px)}
.ebbs-about h3{font:600 clamp(18px,2.2vw,28px)/1.15 ${SERIF}}
.ebbs-tier{color:#d3c7ac}
.ebbs-tier b{color:var(--ebbs-c)}
.ebbs-lore{padding-top:4px;font-size:13px;color:#d3c7ac}
.ebbs-designs{display:grid;grid-template-columns:repeat(auto-fit,minmax(76px,1fr));gap:6px;padding:2px}
.ebbs-root .ebbs-chip{display:grid;place-content:center;padding:3px 4px;font-size:14px;font-weight:600;text-align:center}
.ebbs-chip small{font-size:12px;font-weight:400;color:#d3c7ac}
.ebbs-root .ebbs-chip[aria-pressed=true]{border-color:var(--ebbs-c);background:color-mix(in srgb,var(--ebbs-c) 26%,#1b1713)}
.ebbs-stats{display:grid;align-content:start;gap:clamp(3px,1.4vh,14px)}
.ebbs-note{font-size:12px;color:#d3c7ac}
.ebbs-row{display:grid;grid-template-columns:1fr auto;gap:2px 8px;line-height:1.15}
.ebbs-value{font-variant-numeric:tabular-nums}
.ebbs-value .up{color:#9be27a}
.ebbs-value .down{color:#ff9a7a}
.ebbs-value em{font-style:normal;color:#f0c65a}
.ebbs-track{position:relative;grid-column:1/-1;height:clamp(5px,1.1vh,9px);border-radius:5px;overflow:hidden;background:rgba(243,230,200,.13)}
.ebbs-track i{position:absolute;top:0;bottom:0;background:var(--ebbs-c)}
.ebbs-track i.up{background:#9be27a}
.ebbs-track i.down{background:#ff9a7a;opacity:.55}
.ebbs-foot{grid-column:1/-1;display:flex;gap:8px}
.ebbs-root .ebbs-foot button{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:2px 14px;padding:4px 12px;min-height:48px;font-size:16px;font-weight:600}
.ebbs-root .ebbs-forge{border-color:var(--ebbs-c);background:color-mix(in srgb,var(--ebbs-c) 42%,#1b1713)}
.ebbs-root .ebbs-foot button:hover:not(:disabled){filter:brightness(1.15)}
.ebbs-root .ebbs-foot button:active:not(:disabled){transform:scale(.985)}
.ebbs-root .ebbs-foot button:disabled{border-color:rgba(243,230,200,.22);background:#1b1713;color:#b9ad93}
.ebbs-price{display:flex;gap:10px;font-size:14px;font-variant-numeric:tabular-nums}
.ebbs-price .short{color:#ff9a7a}
.ebbs-said{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (orientation:portrait){
  .ebbs-body{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);max-height:none}
  .ebbs-cards{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:auto}
  .ebbs-root .ebbs-card{flex-direction:column;justify-content:flex-start;text-align:center;padding:8px 4px}
  .ebbs-words{justify-items:center}
  .ebbs-detail{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;align-content:start;gap:14px}
  .ebbs-designs{grid-template-columns:repeat(5,minmax(0,1fr))}
  .ebbs-root .ebbs-foot button{padding:6px}
}
@media (max-height:380px){.ebbs-lore{display:none}}
@media (max-width:480px){.ebbs-root .ebbs-tab{font-size:14px}.ebbs-crest{display:none}.ebbs-purse{flex-direction:column;align-items:flex-end}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebbs-css')) return
  const s = doc.createElement('style')
  s.id = 'ebbs-css'
  s.textContent = CSS
  doc.head.append(s)
}
