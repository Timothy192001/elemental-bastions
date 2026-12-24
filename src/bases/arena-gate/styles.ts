// The arena doors' own CSS (prefix ebag-), put into the page once.
const CSS = `
.ebag-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;
  gap:clamp(8px,2.4vh,22px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  background:radial-gradient(90% 90% at 50% 100%,color-mix(in srgb,var(--ebag-c) 14%,transparent),transparent 70%),#14110e}
.ebag-root *{box-sizing:border-box}
.ebag-root[hidden]{display:none}
.ebag-head,.ebag-body{width:100%;max-width:1160px;margin:0 auto}
.ebag-head{display:flex;align-items:center;justify-content:space-between;min-height:44px;gap:16px}
.ebag-root h2{margin:0;font:600 clamp(20px,3.4vh,34px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebag-root h3{margin:0 0 6px;font-size:clamp(12px,1.25vw,16px);font-weight:600;color:#b9ad93}
.ebag-root p{margin:0}
.ebag-body{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(250px,1fr);gap:clamp(12px,2vw,28px);height:min(480px,calc(100% - 60px));min-height:270px}
.ebag-doors{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(6px,1vw,14px);min-width:0}
.ebag-root .ebag-door{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,1.8vh,16px);min-width:0;padding:16px 8px;
  border:1px solid rgba(243,230,200,.22);border-radius:999px 999px 8px 8px;color:inherit;font-family:inherit;text-align:center;cursor:pointer;touch-action:manipulation;
  background:linear-gradient(90deg,transparent calc(50% - .5px),rgba(243,230,200,.05) 0 calc(50% + .5px),transparent 0),#1b1713;transition:border-color .18s,background-color .18s}
.ebag-root .ebag-door:hover{border-color:var(--ebag-c)}
.ebag-root .ebag-door[aria-checked=true]{border-color:var(--ebag-c);box-shadow:inset 0 0 0 1px var(--ebag-c);background:linear-gradient(transparent,color-mix(in srgb,var(--ebag-c) 26%,transparent)),#1b1713}
.ebag-tag{font-size:clamp(12px,1.25vw,16px);font-weight:600;color:var(--ebag-c)}
.ebag-name{font:600 clamp(17px,2.1vw,26px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebag-blurb{min-height:4.05em;font-size:clamp(12px,1.15vw,15px);line-height:1.35;color:#d3c7ac;text-wrap:balance}
.ebag-panel{display:flex;flex-direction:column;justify-content:space-between;gap:12px;min-width:0}
.ebag-levels{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.ebag-root .ebag-level,.ebag-root .ebag-back,.ebag-root .ebag-enter{min-height:44px;border-radius:10px;font:600 16px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebag-root .ebag-level{padding:0 2px;border:1px solid rgba(243,230,200,.22);background:#1b1713;color:inherit;font-size:14px}
.ebag-root .ebag-level[aria-checked=true]{border-color:var(--ebag-c);box-shadow:inset 0 0 0 1px var(--ebag-c);background:color-mix(in srgb,var(--ebag-c) 22%,#1b1713)}
.ebag-win{font-size:clamp(20px,2.4vw,30px);font-weight:600;line-height:1.2;color:var(--ebag-c);font-variant-numeric:tabular-nums}
.ebag-rest{margin-top:4px!important;font-size:clamp(13px,1.2vw,15px);line-height:1.35;color:#d3c7ac;font-variant-numeric:tabular-nums}
.ebag-root .ebag-back{padding:0 18px;border:1px solid rgba(243,230,200,.35);background:transparent;color:inherit}
.ebag-root .ebag-enter{flex:none;width:100%;border:0;background:var(--ebag-c);color:#14110e}
.ebag-root .ebag-enter:hover{filter:brightness(1.1)}
.ebag-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
@media (orientation:portrait){
  .ebag-root{justify-content:flex-start}
  .ebag-body{grid-template-columns:minmax(0,1fr);height:auto}
  .ebag-door{min-height:200px}
  .ebag-panel{gap:20px}
}
@media (max-width:480px){.ebag-doors{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.ebag-root *{transition:none!important}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebag-css')) return
  const s = doc.createElement('style')
  s.id = 'ebag-css'
  s.textContent = CSS
  doc.head.append(s)
}
