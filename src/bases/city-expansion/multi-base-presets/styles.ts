// The gallery's and the plan editor's CSS (prefix ebmb-), put into the page once.
const CSS = `
.ebmb-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;color:#f3e6c8;background:#15120f;
  font:15px/1.35 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:pan-y;
  --l:max(16px,env(safe-area-inset-left));--r:max(16px,env(safe-area-inset-right));--t:max(10px,env(safe-area-inset-top));--b:max(14px,env(safe-area-inset-bottom))}
.ebmb-root *{box-sizing:border-box}
.ebmb-root[hidden],.ebmb-root [hidden]{display:none!important}
.ebmb-root button,.ebmb-root input,.ebmb-root textarea{font:inherit;color:inherit}
.ebmb-root button{min-height:44px;padding:0 14px;border:1px solid rgba(243,230,200,.24);border-radius:9px;background:#241f19;cursor:pointer;touch-action:manipulation;font-weight:600}
.ebmb-root button:hover{background:#302920}
.ebmb-root button:disabled{opacity:.42;cursor:default}
.ebmb-root :is(button,input,textarea,canvas):focus-visible{outline:2px solid #fff3d2;outline-offset:2px}
.ebmb-root .ebmb-go{border-color:transparent;background:#f3e6c8;color:#1a1510}
.ebmb-root .ebmb-go:hover{background:#fff6e0}
.ebmb-root .ebmb-danger{color:#ffb3a2}
.ebmb-root .ebmb-danger.ebmb-sure{background:#a5342a;border-color:transparent;color:#fff}
.ebmb-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;padding:var(--t) var(--r) 10px var(--l);background:#15120f;box-shadow:0 1px 0 rgba(243,230,200,.12)}
.ebmb-head h2,.ebmb-body h3,.ebmb-name{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;margin:0}
.ebmb-head h2{font-size:24px;margin-right:auto}
.ebmb-body{max-width:1400px;margin:0 auto;padding:14px var(--r) calc(var(--b) + 48px) var(--l)}
.ebmb-body h3{font-size:19px;margin:10px 0}
.ebmb-body section+section{margin-top:26px}
.ebmb-count{font:500 14px/1 "Avenir Next","Segoe UI",sans-serif;color:#b8ab90;margin-left:10px}
.ebmb-empty{margin:0;color:#b8ab90}
.ebmb-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(258px,1fr));gap:14px}
.ebmb-card{--c:#fff;display:flex;flex-direction:column;border-radius:12px;overflow:hidden;background:#1e1a15;border:1px solid rgba(243,230,200,.14)}
.ebmb-card.ebmb-on{border-color:var(--c);box-shadow:0 0 0 1px var(--c)}
.ebmb-pic{position:relative;aspect-ratio:16/10;background:linear-gradient(color-mix(in srgb,var(--c) 30%,#1e1a15),color-mix(in srgb,var(--c) 8%,#1e1a15))}
.ebmb-pic canvas{display:block;width:100%;height:100%}
.ebmb-info{display:flex;flex-direction:column;gap:8px;padding:10px 12px 12px;flex:1}
.ebmb-name{font-size:19px;line-height:1.2}
.ebmb-root button.ebmb-name{align-self:stretch;min-height:44px;margin:-8px;padding:0 8px;border-color:transparent;background:none;text-align:left;font:600 19px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;width:calc(100% + 16px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebmb-root button.ebmb-name:hover{background:#2a241c}
.ebmb-root input{min-height:44px;padding:0 10px;border:1px solid rgba(243,230,200,.4);border-radius:9px;background:#100d0b;user-select:text;-webkit-user-select:text;min-width:0}
.ebmb-kind{color:color-mix(in srgb,var(--c) 72%,#fff);font-weight:600;font-size:14px}
.ebmb-blurb{margin:0;color:#cfc3a8;font-size:14px;flex:1}
.ebmb-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin:0}
.ebmb-stats div{display:flex;flex-direction:column-reverse}
.ebmb-stats dt{font-size:12.5px;color:#b8ab90}
.ebmb-stats dd{margin:0;font-weight:700;font-size:20px;line-height:1.15;font-variant-numeric:tabular-nums}
.ebmb-warn{margin:0;color:#ffc27a;font-size:13.5px}
.ebmb-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:auto}
.ebmb-acts button{padding:0 6px}
.ebmb-wide{grid-column:1/-1}
.ebmb-held{display:grid;place-items:center;min-height:44px;font-weight:600;color:color-mix(in srgb,var(--c) 72%,#fff)}
.ebmb-say{position:fixed;left:50%;bottom:var(--b);z-index:5;transform:translateX(-50%);max-width:min(560px,92vw);padding:10px 16px;border-radius:9px;background:#f3e6c8;color:#1a1510;font-weight:600;
  opacity:0;pointer-events:none;transition:opacity .16s}
.ebmb-say.ebmb-shown{opacity:1}
.ebmb-sheet{position:fixed;inset:0;z-index:3;display:grid;place-items:center;padding:12px;background:rgba(8,6,5,.72)}
.ebmb-sheet>div{display:flex;flex-direction:column;gap:10px;width:min(560px,100%);max-height:100%;padding:16px;border-radius:12px;background:#1e1a15;border:1px solid rgba(243,230,200,.2)}
.ebmb-sheet h3{margin:0;font:600 19px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebmb-sheet p{margin:0;color:#cfc3a8}
.ebmb-sheet textarea{width:100%;height:clamp(80px,26vh,200px);padding:10px;border-radius:9px;border:1px solid rgba(243,230,200,.4);background:#100d0b;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace;resize:none;user-select:text;-webkit-user-select:text}
.ebmb-row{display:flex;flex-wrap:wrap;gap:8px}
.ebmb-row .ebmb-go{margin-left:auto}
.ebmb-edit{position:fixed;inset:0;z-index:3;display:flex;flex-direction:column;background:#15120f}
.ebmb-edit .ebmb-head input{flex:1 1 140px;max-width:300px;font-weight:600}
.ebmb-edit .ebmb-head .ebmb-go{margin-left:auto}
.ebmb-work{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,380px);gap:14px;padding:12px var(--r) var(--b) var(--l)}
.ebmb-plan{min-width:0;min-height:0;display:grid;place-items:center;overflow:hidden}
.ebmb-plan canvas{display:block;touch-action:none;cursor:pointer;border-radius:6px}
.ebmb-side{min-height:0;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:2px}
.ebmb-styles{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.ebmb-root .ebmb-styles button{--c:#fff;padding:0 4px;border-color:color-mix(in srgb,var(--c) 45%,transparent)}
.ebmb-root .ebmb-styles button[aria-pressed=true]{background:color-mix(in srgb,var(--c) 42%,#1e1a15);border-color:var(--c);box-shadow:0 0 0 1px var(--c)}
.ebmb-parts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ebmb-root .ebmb-parts button{display:grid;grid-template-columns:14px 1fr auto;align-items:center;gap:8px;padding:0 10px;text-align:left;font-size:14px;line-height:1.1}
.ebmb-parts i{width:14px;height:14px;border-radius:3px}
.ebmb-parts small{color:#b8ab90;font-weight:500;font-variant-numeric:tabular-nums}
.ebmb-root .ebmb-parts button[aria-pressed=true]{background:#f3e6c8;color:#1a1510}
.ebmb-parts button[aria-pressed=true] small{color:#5b5142}
.ebmb-pick{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:10px;background:#241f19}
.ebmb-pick strong{font-size:16px}
.ebmb-pick .ebmb-row button{flex:1 1 auto;padding:0 10px}
.ebmb-hint{margin:0;color:#b8ab90;font-size:14px}
@media (max-width:720px) and (orientation:portrait){
  .ebmb-head{flex-wrap:wrap}
  .ebmb-head h2{flex:1 0 100%}
  .ebmb-work{grid-template-columns:minmax(0,1fr);grid-template-rows:min(92vw,46vh) minmax(0,1fr)}
  .ebmb-edit .ebmb-head input{order:9;max-width:none;flex:1 0 100%}
}
@media (max-height:480px){
  .ebmb-head{padding-bottom:6px;padding-top:max(6px,env(safe-area-inset-top))}
  .ebmb-work{padding-top:8px;gap:12px}
}
@media (prefers-reduced-motion:reduce){.ebmb-say{transition:none}}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebmb-style')) return
  const tag = doc.createElement('style')
  tag.id = 'ebmb-style'
  tag.textContent = CSS
  doc.head.append(tag)
}
