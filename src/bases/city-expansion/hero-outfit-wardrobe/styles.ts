// The wardrobe panel's own CSS (prefix ebwo-), put into the page once.
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const CSS = `
.ebwo-root{position:fixed;z-index:40;top:0;right:0;bottom:0;width:clamp(330px,34vw,420px);display:flex;flex-direction:column;gap:10px;
  padding:max(12px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) 16px;
  color:#f3e6c8;font:14px/1.3 "Avenir Next","Segoe UI",sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  background:#14110e;border-left:1px solid rgba(243,230,200,.22)}
.ebwo-root,.ebwo-root *{box-sizing:border-box}
.ebwo-root[hidden]{display:none}
.ebwo-root h2,.ebwo-root p{margin:0}
.ebwo-root button{font-family:inherit;color:inherit;cursor:pointer;touch-action:manipulation;min-height:44px;border-radius:8px;border:1px solid rgba(243,230,200,.22);background:#1b1713}
.ebwo-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebwo-root button:disabled{cursor:default;color:#a3977e}
.ebwo-head{flex:none;display:flex;align-items:center;gap:10px}
.ebwo-crest{color:var(--ebwo-c);line-height:0}
.ebwo-crest svg{width:32px;height:32px}
.ebwo-title{flex:1;min-width:0}
.ebwo-title h2{font:600 21px/1.1 ${SERIF}}
.ebwo-title span{display:block;font-size:13px;color:#d3c7ac;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ebwo-root .ebwo-close{padding:0 14px;font-weight:600;background:transparent}
.ebwo-tabs{flex:none;display:grid;grid-template-columns:repeat(6,auto);border-bottom:1px solid rgba(243,230,200,.22)}
.ebwo-root .ebwo-tab{min-width:0;padding:0 2px;border:0;border-bottom:3px solid transparent;border-radius:0;background:transparent;color:#d3c7ac;font-size:14px;font-weight:600}
.ebwo-root .ebwo-tab[aria-selected=true]{color:#f3e6c8;border-bottom-color:var(--ebwo-c)}
.ebwo-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px}
.ebwo-list{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
.ebwo-list.wide{grid-template-columns:minmax(0,1fr)}
.ebwo-root .ebwo-opt{display:flex;align-items:center;gap:10px;padding:6px 10px;text-align:left}
.ebwo-root .ebwo-opt[aria-pressed=true]{border-color:var(--ebwo-c);box-shadow:inset 0 0 0 1px var(--ebwo-c);background:color-mix(in srgb,var(--ebwo-c) 16%,#1b1713)}
.ebwo-words{display:grid;gap:1px;min-width:0}
.ebwo-words b{font-weight:600}
.wide .ebwo-words b{font:600 16px/1.2 ${SERIF}}
.ebwo-words small{font-size:13px;color:#d3c7ac}
.ebwo-dot{flex:none;width:28px;height:28px;border-radius:6px;border:1px solid rgba(243,230,200,.35);background:var(--dye)}
.ebwo-dot.metal{border-radius:50%;background:linear-gradient(135deg,color-mix(in srgb,var(--dye) 55%,#fff),var(--dye) 45%,color-mix(in srgb,var(--dye) 60%,#000))}
.ebwo-trio{flex:none;display:flex;width:54px;height:34px;border-radius:6px;overflow:hidden;border:1px solid rgba(243,230,200,.35)}
.ebwo-trio i{flex:1;background:var(--dye)}
.ebwo-trio i:first-child{flex:2}
.ebwo-foot{flex:none;display:grid;gap:8px;grid-template-columns:auto 1fr}
.ebwo-foot p{grid-column:1/-1;font-size:13px;color:#f0b48a}
.ebwo-foot p:empty{display:none}
.ebwo-root .ebwo-foot button{padding:0 14px;font-size:15px;font-weight:600}
.ebwo-root .ebwo-save:not(:disabled){border-color:var(--ebwo-c);background:color-mix(in srgb,var(--ebwo-c) 42%,#1b1713)}
.ebwo-root button:hover:not(:disabled){filter:brightness(1.15)}
@media (max-height:460px) and (orientation:landscape){
  .ebwo-root{width:clamp(320px,42vw,370px);gap:6px;padding-top:max(6px,env(safe-area-inset-top));padding-bottom:max(6px,env(safe-area-inset-bottom))}
}
@media (orientation:portrait) and (max-width:760px){
  .ebwo-root{top:auto;left:0;width:auto;height:min(50%,440px);padding:10px max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));border-left:0;border-top:1px solid rgba(243,230,200,.22)}
}
`

export function addStyles(doc: Document): void {
  if (doc.getElementById('ebwo-css')) return
  const s = doc.createElement('style')
  s.id = 'ebwo-css'
  s.textContent = CSS
  doc.head.append(s)
}
