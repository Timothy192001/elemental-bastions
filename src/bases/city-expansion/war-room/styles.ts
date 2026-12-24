// The War Table panel's own CSS (prefix ebwr-), put into the page once.
const CSS = `
.ebwr-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.5vh,16px);
  padding:max(8px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.2vw,16px)/1.4 "Avenir Next","Segoe UI",sans-serif;background:linear-gradient(color-mix(in srgb,var(--c) 15%,#14110e),#14110e 55%);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebwr-root *{box-sizing:border-box}
.ebwr-root [hidden],.ebwr-root[hidden]{display:none}
.ebwr-root svg{display:block;width:100%;height:100%}
.ebwr-head,.ebwr-body{width:100%;max-width:1080px;margin:0 auto}
.ebwr-head{display:grid;flex:none;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px 16px}
.ebwr-root h2,.ebwr-root h3,.ebwr-figure b{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15;text-wrap:balance}
.ebwr-root h2{font-size:clamp(19px,3.1vh,30px)}
.ebwr-root h3{font-size:clamp(16px,1.7vw,21px)}
.ebwr-root p{margin:0;color:#d9ceb4;text-wrap:pretty}
.ebwr-root button{min-height:44px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:transparent;color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebwr-root button:hover{border-color:#f3e6c8}
.ebwr-root button:focus-visible,.ebwr-body:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebwr-root button[aria-selected=true],.ebwr-root button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 34%,#1b1713)}
.ebwr-tabs{display:flex;gap:6px}
.ebwr-tabs button,.ebwr-root .ebwr-back{padding:0 16px}
.ebwr-body{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 10px}
.ebwr-two{display:grid;gap:clamp(12px,2.4vw,32px);align-items:start}
.ebwr-over{grid-template-columns:min(40%,58vh) minmax(0,1fr)}
.ebwr-plan{margin:0}
.ebwr-plan canvas{display:block;width:100%;aspect-ratio:1;border-radius:10px}
.ebwr-plan figcaption{margin-top:6px;color:#d9ceb4}
.ebwr-stack{display:grid;gap:clamp(10px,2.4vh,22px)}
.ebwr-figure{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 12px}
.ebwr-figure b{font-size:clamp(28px,4vw,46px);font-variant-numeric:tabular-nums}
.ebwr-rows{display:grid;gap:clamp(4px,1vh,9px);margin:8px 0 0}
.ebwr-rows div{display:grid;grid-template-columns:minmax(92px,28%) minmax(0,1fr) minmax(64px,auto);align-items:center;gap:10px}
.ebwr-rows dt,.ebwr-rows dd{margin:0}
.ebwr-rows dd:last-child{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
.ebwr-bar{position:relative;height:9px;border-radius:5px;background:#3a332b}
.ebwr-bar i{position:absolute;inset:0 auto 0 0;border-radius:5px;background:color-mix(in srgb,var(--b,var(--c)) 70%,#f3e6c8)}
.ebwr-bar u{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1px;border-radius:2px;background:#f3e6c8;box-shadow:0 0 0 2px #14110e}
.ebwr-roles{display:flex;flex-wrap:wrap;gap:2px 18px;margin:8px 0 0;padding:0;list-style:none}
.ebwr-roles b{font-variant-numeric:tabular-nums}
.ebwr-low{color:#ffc27a}
.ebwr-pick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:clamp(10px,2vh,18px)}
.ebwr-root .ebwr-pick button{display:flex;align-items:center;justify-content:center;gap:9px;min-height:52px;font-size:15px}
.ebwr-root .ebwr-pick button[aria-pressed=true]{border-color:var(--b);background:color-mix(in srgb,var(--b) 30%,#1b1713)}
.ebwr-pick i{flex:none;width:30px;height:30px;color:color-mix(in srgb,var(--b) 50%,#f3e6c8)}
.ebwr-pick em{font-style:normal;font-weight:500}
.ebwr-facts{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
.ebwr-traits{display:grid;gap:clamp(8px,2vh,16px);margin:0}
.ebwr-traits dt{font-weight:600}
.ebwr-traits dd{margin:2px 0 0;color:#d9ceb4;text-wrap:pretty}
.ebwr-key{display:inline-block;width:3px;height:13px;margin:0 6px 0 2px;border-radius:2px;background:#f3e6c8;vertical-align:-2px}
.ebwr-ladder{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin:clamp(12px,3vh,26px) 0 0;padding:0;list-style:none;text-align:center}
.ebwr-ladder li{display:grid;justify-items:center;align-content:start;gap:3px;padding:10px 4px;border-radius:12px}
.ebwr-ladder li[aria-current]{background:color-mix(in srgb,var(--c) 26%,#211b16)}
.ebwr-ladder i{width:clamp(34px,9vh,64px);height:clamp(34px,9vh,64px);color:var(--b)}
.ebwr-ladder b{font-size:.94em;line-height:1.2;text-wrap:balance}
.ebwr-ladder span{color:#d9ceb4;font-variant-numeric:tabular-nums}
.ebwr-goal{max-width:560px;margin-top:10px}
.ebwr-goal .ebwr-bar{margin-bottom:7px}
@media (max-width:700px) and (orientation:portrait){
  .ebwr-head{grid-template-columns:minmax(0,1fr) auto}
  .ebwr-tabs{grid-row:2;grid-column:1/3}
  .ebwr-tabs button{flex:1 1 0;padding:0 6px}
  .ebwr-over,.ebwr-facts{grid-template-columns:minmax(0,1fr)}
  .ebwr-plan{width:min(100%,46vh);margin:0 auto}
  .ebwr-root .ebwr-pick button{flex-direction:column;gap:3px;padding:6px 2px}
  .ebwr-ladder{grid-template-columns:minmax(0,1fr);text-align:left}
  .ebwr-ladder li{grid-template-columns:44px minmax(0,1fr) auto;align-items:center;gap:12px;padding:6px 10px}
  .ebwr-ladder i{width:40px;height:40px}
  .ebwr-ladder b{justify-self:start}
}
@media (max-height:430px){
  .ebwr-root{gap:6px}
  .ebwr-tabs button,.ebwr-root .ebwr-back{padding:0 13px}
  .ebwr-root .ebwr-pick button{min-height:44px}
  .ebwr-pick i{width:24px;height:24px}
}
`

export function addStyles(): void {
  if (document.getElementById('ebwr-css')) return
  const s = document.createElement('style')
  s.id = 'ebwr-css'
  s.textContent = CSS
  document.head.append(s)
}
