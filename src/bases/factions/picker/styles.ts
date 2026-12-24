// The picker's own CSS (prefix ebfp-), put into the page once.
const CSS = `
.ebfp-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;
  gap:clamp(8px,2.4vh,22px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  background:radial-gradient(90% 90% at 50% 0%,color-mix(in srgb,var(--ebfp-c) 20%,transparent),transparent 70%),#14110e;}
.ebfp-root *{box-sizing:border-box}
.ebfp-root[hidden]{display:none}
.ebfp-head,.ebfp-body{width:100%;max-width:1160px;margin:0 auto}
.ebfp-head{display:flex;align-items:center;justify-content:space-between;min-height:44px;gap:16px}
.ebfp-head h2{margin:0;font:600 clamp(20px,3.4vh,34px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebfp-body{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(236px,1fr);gap:clamp(12px,2vw,28px);height:min(560px,calc(100% - 60px));min-height:286px}
.ebfp-has-preview .ebfp-body{grid-template-columns:minmax(0,1.55fr) minmax(110px,.6fr) minmax(236px,1fr)}
.ebfp-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(6px,1vw,14px);min-width:0}
.ebfp-root .ebfp-card{--c:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,1.8vh,16px);min-width:0;
  padding:10px 6px;border:1px solid color-mix(in srgb,var(--c) 32%,transparent);border-radius:12px;cursor:pointer;text-align:center;color:inherit;
  background:linear-gradient(color-mix(in srgb,var(--c) 9%,#1b1713),#1b1713);touch-action:manipulation;transition:border-color .18s,background-color .18s,transform .18s}
.ebfp-root .ebfp-card:hover{border-color:var(--c)}
.ebfp-root .ebfp-card[aria-checked=true]{border-color:var(--c);box-shadow:inset 0 0 0 1px var(--c);background:linear-gradient(color-mix(in srgb,var(--c) 30%,#1b1713),color-mix(in srgb,var(--c) 7%,#1b1713))}
.ebfp-card svg{width:min(76%,104px);height:auto;color:var(--c);opacity:.72;transition:opacity .18s,transform .25s}
.ebfp-card[aria-checked=true] svg{opacity:1;transform:scale(1.08)}
.ebfp-name{font:600 clamp(17px,2.1vw,26px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebfp-lore{font-size:clamp(12px,1.15vw,15px);line-height:1.35;min-height:5.4em;color:#d3c7ac;text-wrap:balance}
.ebfp-now{min-height:1.2em;font-size:12px;line-height:1.2;color:var(--c)}
.ebfp-preview{position:relative;min-width:0;min-height:0;overflow:hidden;border-radius:12px;background:radial-gradient(60% 34% at 50% 88%,color-mix(in srgb,var(--ebfp-c) 34%,transparent),transparent)}
.ebfp-preview>*{position:absolute;inset:0;width:100%;height:100%}
.ebfp-preview canvas{display:block;object-fit:contain}
.ebfp-panel{display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-width:0}
.ebfp-stats{display:grid;flex:0 1 62%;align-content:space-between;gap:clamp(4px,1.5vh,16px)}
.ebfp-row{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:2px 8px;font-size:clamp(12px,1.25vw,16px);line-height:1.2}
.ebfp-num{font-weight:600;font-variant-numeric:tabular-nums}
.ebfp-track{grid-column:1/-1;height:clamp(6px,1.3vh,10px);border-radius:5px;overflow:hidden;background:rgba(243,230,200,.13)}
.ebfp-fill{height:100%;border-radius:5px;background:var(--ebfp-c);transform-origin:0 50%;transform:scaleX(0)}
.ebfp-lists{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:clamp(12px,1.15vw,15px);line-height:1.3}
.ebfp-lists h3{margin:0 0 2px;font-size:inherit;font-weight:600;color:var(--ebfp-c)}
.ebfp-lists div+div h3{color:#b9ad93}
.ebfp-lists ul{margin:0;padding:0;list-style:none}
.ebfp-root .ebfp-confirm,.ebfp-root .ebfp-cancel{min-height:44px;border-radius:10px;font:600 16px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebfp-root .ebfp-confirm{flex:none;width:100%;border:0;background:var(--ebfp-c);color:#14110e}
.ebfp-root .ebfp-confirm:hover{filter:brightness(1.1)}
.ebfp-root .ebfp-cancel{padding:0 18px;border:1px solid rgba(243,230,200,.35);background:transparent;color:inherit}
.ebfp-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
@media (max-width:900px){.ebfp-lore{min-height:8.1em}}
@media (orientation:portrait){
  .ebfp-root{justify-content:flex-start}
  .ebfp-body,.ebfp-has-preview .ebfp-body{grid-template-columns:minmax(0,1fr);height:auto}
  .ebfp-card{min-height:190px}
  .ebfp-lore{min-height:2.7em}
  .ebfp-preview{height:34vh}
  .ebfp-panel{gap:18px}
}
@media (max-width:480px){.ebfp-cards{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.ebfp-root *{transition:none!important}}
.ebfp-still *{transition:none!important}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebfp-css')) return
  const s = doc.createElement('style')
  s.id = 'ebfp-css'
  s.textContent = CSS
  doc.head.append(s)
}
