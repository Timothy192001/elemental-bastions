// The walkable city's own CSS (prefix ebct-), put into the page once. It lies right under the base screen (z 39), so a
// building's screen opens over the city.
const CSS = `
.ebct-root{position:fixed;inset:0;z-index:38;overflow:hidden;background:#14110e;color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebct-root[hidden],.ebct-root [hidden]{display:none}
.ebct-root canvas{position:absolute;inset:0;width:100%;height:100%;display:block;outline:none}
.ebct-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:8px;pointer-events:none;
  padding:max(8px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) 18px max(12px,env(safe-area-inset-left));background:linear-gradient(rgba(10,8,6,.55),transparent)}
.ebct-top h2{flex:1;min-width:0;margin:0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 clamp(17px,2.6vh,24px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;text-shadow:0 1px 4px rgba(0,0,0,.7)}
.ebct-top button{pointer-events:auto;flex:none;min-width:44px;min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.72);color:inherit;font:600 14px/1.15 inherit;font-family:inherit;cursor:pointer;touch-action:manipulation}
.ebct-top button:hover{border-color:#f3e6c8}
.ebct-top button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebct-hint{position:absolute;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:92%;margin:0;padding:6px 14px;border-radius:14px;background:rgba(14,12,10,.62);text-align:center;pointer-events:none;transition:opacity .6s}
.ebct-hint.gone{opacity:0}
.ebct-veil{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--c) 22%,#17130f),#14110e 70%);transition:opacity .45s;pointer-events:none}
.ebct-veil.gone{opacity:0}
.ebct-veil b{font:600 clamp(24px,5vh,40px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebct-veil i{display:block;width:min(280px,60vw);height:3px;border-radius:2px;background:rgba(243,230,200,.2);overflow:hidden}
.ebct-veil i::after{content:"";display:block;height:100%;width:100%;background:var(--c);transform:scaleX(var(--done,0));transform-origin:0 50%;transition:transform .2s}
.ebct-veil p{margin:0;color:#d3c7ac}
@media (prefers-reduced-motion:reduce){.ebct-hint,.ebct-veil,.ebct-veil i::after{transition:none}}
`

export function addCityStyles(doc: Document = document): void {
  if (doc.getElementById('ebct-css')) return
  const s = doc.createElement('style')
  s.id = 'ebct-css'
  s.textContent = CSS
  doc.head.append(s)
}
