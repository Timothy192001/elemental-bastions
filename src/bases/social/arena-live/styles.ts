// The live arena's own CSS (prefix ebal-), put into the page once.
const CSS = `
.ebal-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;overflow:hidden;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;background:#14110e;font:15px/1.35 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebal-root.over{z-index:71}
.ebal-root[hidden],.ebal-root [hidden],.ebal-toast[hidden]{display:none!important}
.ebal-root *,.ebal-toast *{box-sizing:border-box}
.ebal-root h2,.ebal-root h3,.ebal-root p,.ebal-toast p{margin:0}
.ebal-root h2{font:600 clamp(20px,3.2vh,32px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebal-root h3{font-size:14px;font-weight:600;color:#b9ad93}
.ebal-dim{color:#b9ad93}
.ebal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;max-width:1100px;margin:0 auto}
.ebal-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:20px;width:100%;max-width:1100px;margin:0 auto}
.ebal-col{display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.ebal-mid{margin:auto;width:min(560px,100%);max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:12px;touch-action:pan-y}
.ebal-row{display:flex;gap:8px;align-items:center}
.ebal-row>button{flex:1}
.ebal-root button,.ebal-toast button{min-height:44px;padding:6px 14px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:#1f1a15;color:inherit;font:600 15px/1.2 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebal-root button:hover:not(:disabled),.ebal-toast button:hover{border-color:#e2b84a}
.ebal-root button:focus-visible,.ebal-toast button:focus-visible{outline:2px solid #f3e6c8;outline-offset:-3px}
.ebal-root button:disabled{opacity:.45;cursor:default}
.ebal-root button[aria-pressed=true]{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebal-root .ebal-go,.ebal-toast .ebal-go{border-color:#e2b84a;background:#e2b84a;color:#1c160a}
.ebal-root .ebal-who{display:flex;align-items:center;gap:10px;flex:none;width:100%;text-align:left}
.ebal-dot{flex:none;width:12px;height:12px;border-radius:50%;background:var(--c)}
.ebal-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebal-who small{font-weight:400;color:#b9ad93}
.ebal-who b{color:#e2b84a}
.ebal-card{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid rgba(243,230,200,.22);border-radius:12px;background:#1b1713}
.ebal-lane{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto;gap:10px;align-items:center}
.ebal-lane span:nth-child(3){text-align:right}
.ebal-points{font-size:22px;font-weight:600;color:#e2b84a}
.ebal-toast{position:fixed;z-index:41;left:50%;top:max(64px,calc(env(safe-area-inset-top) + 56px));transform:translateX(-50%);width:min(440px,calc(100vw - 24px));display:flex;flex-direction:column;gap:8px;padding:12px;
  border:1px solid #e2b84a;border-radius:12px;background:#1b1713;color:#f3e6c8;font:15px/1.35 "Avenir Next","Segoe UI",sans-serif}
.ebal-ring{position:relative;flex:1;min-height:0;border-radius:12px;overflow:hidden;background:#1b2119}
.ebal-ring canvas{position:absolute;inset:0;width:100%;height:100%}
.ebal-side{flex:1;min-width:0}
.ebal-side.b{text-align:right}
.ebal-bar{height:10px;margin-top:3px;border-radius:5px;background:rgba(0,0,0,.6);overflow:hidden;display:flex}
.ebal-side.b .ebal-bar{justify-content:flex-end}
.ebal-bar i{display:block;width:100%;height:100%;background:var(--c)}
.ebal-score{min-width:76px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums}
@media (orientation:portrait){.ebal-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebal-css')) return
  const s = doc.createElement('style')
  s.id = 'ebal-css'
  s.textContent = CSS
  doc.head.append(s)
}
