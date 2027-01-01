// The edit mode's own CSS (prefix ebbe-), put into the page once.
const CSS = `
.ebbe-on > :not(canvas):not(.ebbe-root):not(:has(canvas)){visibility:hidden!important}
.ebbe-root{position:absolute;inset:0;z-index:5;overflow:hidden;color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;pointer-events:none;
  --l:max(10px,env(safe-area-inset-left));--r:max(10px,env(safe-area-inset-right));--t:max(8px,env(safe-area-inset-top));--b:max(8px,env(safe-area-inset-bottom))}
.ebbe-root [hidden]{display:none!important}
.ebbe-field{position:absolute;inset:0;pointer-events:auto;outline:none;touch-action:none}
.ebbe-root button{pointer-events:auto;box-sizing:border-box;min-width:44px;min-height:44px;margin:0;padding:4px 12px;border:1px solid rgba(243,230,200,.34);border-radius:9px;background:rgba(20,17,14,.84);color:inherit;font:600 14px/1.15 inherit;font-family:inherit;cursor:pointer;touch-action:manipulation}
.ebbe-root button:hover{border-color:#f3e6c8}
.ebbe-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebbe-root button:disabled{opacity:.42;cursor:default;border-color:rgba(243,230,200,.2)}
.ebbe-root button.go{background:#f3e6c8;border-color:#f3e6c8;color:#1a1511}
.ebbe-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:6px;padding:var(--t) var(--r) 14px var(--l);background:linear-gradient(rgba(10,8,6,.6),transparent)}
.ebbe-top h2{flex:1;min-width:0;margin:0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-shadow:0 1px 4px rgba(0,0,0,.7)}
.ebbe-side{position:absolute;right:var(--r);top:calc(var(--t) + 56px);display:flex;flex-direction:column;gap:6px}
.ebbe-side button{padding:0;font-size:20px}
.ebbe-foot{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;align-items:center;gap:6px;padding:0 var(--r) var(--b) var(--l)}
.ebbe-say{margin:0;padding:6px 14px;border-radius:14px;background:rgba(14,12,10,.8);text-align:center}
.ebbe-say.bad{background:#7a1d14;color:#fff}
.ebbe-act{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
.ebbe-shelf{width:100%;max-width:980px;border-radius:12px;background:rgba(20,17,14,.8);pointer-events:auto}
.ebbe-tabs{display:flex;gap:2px;padding:0 6px;border-bottom:1px solid rgba(243,230,200,.16);overflow-x:auto;scrollbar-width:none}
.ebbe-root .ebbe-tabs button{flex:none;border:0;border-bottom:3px solid transparent;border-radius:0;background:none;color:#cdbf9f}
.ebbe-root .ebbe-tabs button[aria-selected=true]{border-bottom-color:var(--c);color:#f3e6c8}
.ebbe-tabs small{font-weight:400;opacity:.8;font-variant-numeric:tabular-nums}
.ebbe-cards{display:flex;gap:6px;padding:7px 8px;overflow-x:auto;overscroll-behavior-x:contain;touch-action:pan-x;scrollbar-width:thin}
.ebbe-root .ebbe-cards button{flex:none;display:flex;align-items:center;gap:8px;min-height:52px;padding:4px 12px 4px 6px;font-weight:500;touch-action:pan-x}
.ebbe-root .ebbe-cards button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 34%,#14110e)}
.ebbe-cards svg{width:40px;height:40px;flex:none}
@media (max-width:640px){.ebbe-top{flex-wrap:wrap}.ebbe-top h2{flex-basis:100%;font-size:18px}.ebbe-top button{flex:1;padding:4px 6px}.ebbe-side{top:calc(var(--t) + 84px)}}
@media (max-height:480px),(max-width:640px){.ebbe-root.busy .ebbe-shelf{display:none}}
@media (max-height:360px){.ebbe-side{flex-direction:row}}
`

export function addEditStyles(doc: Document = document): void {
  if (doc.getElementById('ebbe-css')) return
  const s = doc.createElement('style')
  s.id = 'ebbe-css'
  s.textContent = CSS
  doc.head.append(s)
}
