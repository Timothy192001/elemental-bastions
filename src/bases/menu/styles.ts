// The title screen's own CSS (prefix ebmn-), put into the page once. It stands in the column of the hub's mode cards;
// the hub's fighter goes on standing beside it.
const CSS = `
#menu.ebmn-on :is(.ebhub-head,.ebhub-wallet,.ebhub-foot,.ebhub-side){visibility:hidden}
#menu.ebmn-on .ebhub-stage{grid-area:2/1/4/2;margin-bottom:calc(-1*max(14px,env(safe-area-inset-bottom)))}
#menu:not(.ebmn-on) .ebmn,#menu.ebq-open .ebmn{display:none}
.ebmn{--c:#e2b84a;position:absolute;inset:0;z-index:2;box-sizing:border-box;pointer-events:none;display:flex;justify-content:flex-end;align-items:center;
  padding:max(64px,env(safe-area-inset-top)) max(4vw,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(22px,env(safe-area-inset-left));
  color:#f3e6c8;font-family:system-ui,sans-serif;user-select:none;-webkit-user-select:none}
.ebmn *{box-sizing:border-box}
.ebmn [hidden]{display:none!important}
.ebmn-col{width:min(46vw,520px);display:flex;flex-direction:column;gap:14px}
.ebmn h1{margin:0;font:700 clamp(38px,6.1vw,82px)/.92 var(--serif,Georgia,serif);letter-spacing:.02em;text-transform:uppercase;color:#f0cf74;
  background:linear-gradient(#fff3d0,#e9c25a 55%,#a8751f);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 3px 10px rgba(0,0,0,.55))}
.ebmn-tag{margin:0;font:500 clamp(15px,1.5vw,19px)/1.3 var(--serif,Georgia,serif);color:#e7d7b4}
.ebmn-signs{display:flex;gap:14px}
.ebmn-signs span{width:clamp(28px,3.4vw,42px);color:var(--e);opacity:.5}
.ebmn-signs span.on{opacity:1;filter:drop-shadow(0 0 8px var(--e))}
.ebmn-signs svg{display:block;width:100%;height:auto}
.ebmn-line{margin:0;min-height:1.35em;font-size:14px;line-height:1.35;color:#d9c9a6}
.ebmn-acts{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;pointer-events:auto}
.ebmn-acts button{grid-column:span 2;min-height:48px;padding:6px 10px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:rgba(18,15,12,.72);color:#f3e6c8;
  font:600 16px/1.15 system-ui,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebmn-acts button:hover{border-color:var(--c)}
.ebmn-acts button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmn-acts button.main{grid-column:1/-1;min-height:58px;border-color:#f0cf74;background:linear-gradient(#e9c25a,#c4922c);color:#1b1408;font-size:20px;font-weight:800}
.ebmn-acts.two button,.ebmn-acts.pair button:not(.main){grid-column:span 3}
@media (max-height:500px){
.ebmn{padding-top:max(8px,env(safe-area-inset-top));padding-bottom:max(8px,env(safe-area-inset-bottom))}
.ebmn-col{gap:8px;width:min(48vw,430px)}
.ebmn h1{font-size:clamp(34px,12.5vh,50px)}
.ebmn-signs span{width:26px}
.ebmn-acts button.main{min-height:50px}
}
@media (max-width:700px) and (min-height:501px){
.ebmn{align-items:stretch;justify-content:center;padding:max(64px,calc(env(safe-area-inset-top) + 56px)) max(16px,env(safe-area-inset-right)) max(18px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.ebmn-col{width:100%;max-width:520px;align-items:stretch}
.ebmn h1{font-size:clamp(38px,13vw,64px)}
.ebmn-signs{margin-bottom:auto}
#menu.ebmn-on .ebhub-stage{grid-area:1/1/6/2;margin:calc(max(64px,env(safe-area-inset-top) + 56px) + 150px) 0 170px}
}
`

export function addStyles(): void {
  if (document.getElementById('ebmn-css')) return
  const s = document.createElement('style')
  s.id = 'ebmn-css'
  s.textContent = CSS
  document.head.append(s)
}
