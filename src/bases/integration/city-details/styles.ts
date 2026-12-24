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
.ebct-top button{pointer-events:auto;flex:none;min-width:44px;min-height:44px;padding:4px 14px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.72);color:inherit;font:600 14px/1.15 system-ui;cursor:pointer;touch-action:manipulation}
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
.ebct-views{display:flex;align-items:center;background:#191713dc;border:1px solid #efcc8a75;border-radius:10px;padding:3px}
.ebct-views button{border:none;background:none;min-height:44px;border-radius:7px}
.ebct-top [data-do=build]{font-weight:700;border-color:#e6b860;background:#3a2a15ed}
.ebct-views button[aria-pressed=true],.ebct-top [data-do=build][aria-pressed=true],.ebct-builder button[aria-pressed=true],.ebct-builder [data-do=place],.ebct-pins button[aria-pressed=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebct-root .ebgd-root .ebgd-hint{top:calc(max(8px,env(safe-area-inset-top)) + 60px)}
.ebct-building :is(.ebct-hint,.ebwk-prompt,.ebgd-hint,.ebgd-mark){display:none}
.ebct-builder{position:absolute;bottom:max(16px,env(safe-area-inset-bottom));right:max(16px,env(safe-area-inset-right));width:min(294px,calc(100vw - 52px));padding:10px;
  border-radius:14px;border:1px solid #efcc8a75;background:linear-gradient(150deg,#292318f7,#141311f7);box-shadow:0 6px 24px #0005}
.ebct-row,.ebct-plots{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-bottom:8px}
.ebct-row strong{font:600 19px Georgia,serif}
.ebct-builder :is(button,select),.ebct-pins button{cursor:pointer;color:inherit;background:#302a22;border:1px solid #ead3a768;border-radius:7px;font:600 13px system-ui;min-height:39px;padding:0 10px;touch-action:manipulation}
.ebct-builder button:hover,.ebct-pins button:hover{border-color:#fff2d2}
.ebct-builder [data-do=place],.ebct-plots button{flex:1}
.ebct-builder button:disabled{opacity:.62;cursor:default}
.ebct-builder small{color:#ead3a7}
.ebct-plots .occupied{box-shadow:inset 0 -4px #b08844}
.ebct-pins button{position:absolute;top:0;left:0;border-radius:20px;min-width:40px;border-color:#f4d096;box-shadow:0 2px 10px #0006}
.ebct-pins button[aria-pressed=true]{z-index:1}
.ebct-builder,.ebct-top{z-index:2}
@media(max-width:950px){
  .ebct-top h2{display:none}
  .ebct-top{gap:4px;justify-content:space-between}
  .ebct-top button{padding:4px 8px;font-size:13px}
}
@media(max-width:675px){
  .ebct-top{flex-wrap:wrap;justify-content:center;padding:6px}
  .ebct-views{order:2}
  .ebct-top [data-do=build]{order:3}
  .ebct-top::before{content:"";order:1;flex-basis:100%;height:0}
  .ebct-root .ebgd-root .ebgd-hint{top:116px}
}
@media(max-height:460px){
  .ebct-builder{bottom:5px;right:6px;padding:7px}
  .ebct-row,.ebct-plots{margin-bottom:4px}
  .ebct-builder :is(button,select){min-height:32px}
}
@media (prefers-reduced-motion:reduce){.ebct-hint,.ebct-veil,.ebct-veil i::after{transition:none}}
`

export function addCityStyles(doc: Document = document): void {
  if (doc.getElementById('ebct-css')) return
  const s = doc.createElement('style')
  s.id = 'ebct-css'
  s.textContent = CSS
  doc.head.append(s)
}
