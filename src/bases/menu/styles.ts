// The title screen's own CSS (prefix ebmn-), put into the page once. It stands in the column of the hub's mode cards;
// the hub's fighter goes on standing beside it.
const CSS = `
#menu.ebmn-on :is(.ebhub-head,.ebhub-wallet,.ebhub-foot,.ebhub-side){visibility:hidden}
#menu.ebmn-on .ebhub-stage{grid-area:1/1/4/2;margin:0;width:min(100%,49vw)}
#menu:not(.ebmn-on) .ebmn,#menu.ebq-open .ebmn{display:none}
.ebmn{--c:#e2b84a;position:absolute;inset:0;z-index:2;box-sizing:border-box;pointer-events:none;display:flex;justify-content:flex-end;align-items:center;
  padding:max(64px,env(safe-area-inset-top)) max(4vw,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(22px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:system-ui,sans-serif;user-select:none;-webkit-user-select:none}
.ebmn *{box-sizing:border-box}
.ebmn [hidden]{display:none!important}
.ebmn-col{width:min(46vw,520px);display:flex;flex-direction:column;gap:10px;max-height:100%;overflow-y:auto;scrollbar-width:thin;pointer-events:auto;padding:3px}
.ebmn h1{margin:0;font:700 clamp(38px,6.1vw,82px)/.92 var(--serif,Georgia,serif);letter-spacing:.02em;text-transform:uppercase;color:#f0cf74;
  background:linear-gradient(#fff3d0,#e9c25a 55%,#a8751f);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 3px 10px rgba(0,0,0,.55))}
.ebmn-tag{margin:0;font:500 clamp(15px,1.5vw,19px)/1.3 var(--serif,Georgia,serif);color:#e7d7b4}
.ebmn-signs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;pointer-events:auto}
.ebmn-signs button{display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:2px;background:none;border:0;border-bottom:2px solid transparent;color:#d9c9a6;font:600 13px system-ui,sans-serif;cursor:pointer}
.ebmn-signs svg{display:block;width:clamp(21px,2vw,30px);color:var(--e)}
.ebmn-signs button:is(:hover,:focus-visible,[aria-pressed=true]){border-color:var(--e);background:color-mix(in srgb,var(--e) 10%,transparent);color:#fff}
.ebmn-line{margin:0;min-height:1.35em;font-size:14px;line-height:1.35;color:#d9c9a6}
.ebmn-acts{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;pointer-events:auto}
.ebmn-acts button{grid-column:span 2}
.ebmn-acts button,.ebmn-games button{min-height:48px;padding:6px 10px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:rgba(18,15,12,.72);color:#f3e6c8;
  font:600 16px/1.15 system-ui,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebmn-acts button:hover,.ebmn-games button:hover{border-color:var(--c)}
.ebmn-acts button:focus-visible,.ebmn-games button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmn-acts button.main{grid-column:1/-1;min-height:58px;border-color:#f0cf74;background:linear-gradient(#e9c25a,#c4922c);color:#1b1408;font-size:20px;font-weight:800}
.ebmn-acts.two button,.ebmn-acts.pair button:not(.main){grid-column:span 3}
.ebmn-col>*{flex-shrink:0}
.ebmn-col,.ebmn-col button{touch-action:pan-y}
.ebmn-classic h2{margin:6px 0 8px;font:700 12px/1.25 system-ui,sans-serif;color:#e0c27d;text-transform:uppercase;letter-spacing:.15em}
.ebmn-games{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ebmn-games button{min-height:44px;font-size:15px;text-align:left;padding-left:16px;border-radius:6px;background:rgba(48,43,35,.7)}
.ebmn-games button:hover{background:rgba(86,68,38,.8)}
@media (max-height:760px){
.ebmn-col{gap:6px}
.ebmn h1{font-size:clamp(36px,8vh,60px)}
.ebmn-games{grid-template-columns:repeat(4,minmax(0,1fr))}
.ebmn-games button{font-size:13px;padding:5px;text-align:center;min-height:44px}
}
@media (max-height:500px){
.ebmn{padding-top:max(8px,env(safe-area-inset-top));padding-bottom:max(8px,env(safe-area-inset-bottom))}
.ebmn-col{gap:5px;width:min(48vw,430px)}
.ebmn-tag{display:none}
.ebmn h1{font-size:clamp(24px,3.7vw,35px)}
.ebmn-acts button{min-height:40px;font-size:14px}
.ebmn-classic h2{margin:2px 0 4px}
.ebmn-signs{margin-right:calc(max(12px,env(safe-area-inset-right)) + 106px - max(4vw,env(safe-area-inset-right)))}/* 8 px clear of the gear */
.ebmn-signs button{min-height:35px}
.ebmn-acts button.main{min-height:50px}
}
@media (max-height:500px) and (max-width:780px){
.ebmn-signs{gap:2px}
.ebmn-signs button{flex-direction:column;gap:0;font-size:11px}
}
@media (max-width:700px) and (min-height:501px){
.ebmn{align-items:stretch;justify-content:center;padding:max(64px,calc(env(safe-area-inset-top) + 56px)) max(16px,env(safe-area-inset-right)) max(18px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ebmn-col{width:100%;max-width:520px;align-items:stretch;gap:6px;pointer-events:none}
.ebmn-classic{pointer-events:auto}
.ebmn-games{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.ebmn-games button{font-size:12px;text-align:center;padding:4px 2px;min-height:44px;overflow-wrap:anywhere}
.ebmn-acts button{min-height:44px;font-size:14px}
.ebmn-acts button.main{min-height:48px}
.ebmn-classic h2{margin:2px 0 4px}
.ebmn-tag{font-size:13px}
.ebmn h1{font-size:clamp(24px,7.5vw,40px)}
.ebmn-signs{margin-bottom:auto;gap:2px}
.ebmn-signs button{font-size:12px;gap:3px}
#menu.ebmn-on .ebhub{grid-template-areas:none;grid-template-rows:minmax(0,1fr)}
#menu.ebmn-on .ebhub-stage{grid-area:1/1/2/2;width:100%;margin:calc(max(64px,env(safe-area-inset-top) + 56px) + 100px) 0 calc(315px + env(safe-area-inset-bottom))}
#menu.ebmn-on :is(.ebhub-head,.ebhub-wallet,.ebhub-foot,.ebhub-side){display:none}
}
@media (max-width:700px) and (min-height:501px) and (max-height:650px){
.ebmn-tag{display:none}
.ebmn-col{gap:3px}
.ebmn-acts button,.ebmn-acts button.main{min-height:40px;font-size:14px}
.ebmn-acts{gap:4px}
#menu.ebmn-on .ebhub-stage{margin-top:calc(max(64px,env(safe-area-inset-top) + 56px) + 76px);margin-bottom:calc(277px + env(safe-area-inset-bottom))}
}
`

export function addStyles(): void {
  if (document.getElementById('ebmn-css')) return
  const s = document.createElement('style')
  s.id = 'ebmn-css'
  s.textContent = CSS
  document.head.append(s)
}
