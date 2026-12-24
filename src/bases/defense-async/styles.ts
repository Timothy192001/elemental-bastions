// The defense screen's looks (prefix ebda-): the same dark wood and serif as the War Gate.
const CSS = `
.ebda-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.6vh,16px);
  overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(8px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.15vw,16px)/1.3 "Avenir Next","Segoe UI",sans-serif;background:#14110e;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebda-root *{box-sizing:border-box}
.ebda-root [hidden],.ebda-root[hidden]{display:none!important}
.ebda-root h2,.ebda-root h3,.ebda-root p,.ebda-root ol,.ebda-root dl,.ebda-root dd{margin:0}
.ebda-root h2,.ebda-root h3{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15}
.ebda-root button{min-height:44px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:transparent;color:inherit;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebda-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebda-root button:disabled{opacity:.35;cursor:default}
.ebda-root button[aria-pressed=true],.ebda-root button[aria-selected=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,#1b1713)}
.ebda-head{display:flex;flex:none;align-items:center;gap:10px;width:100%;max-width:1160px;margin:0 auto}
.ebda-head h2{font-size:clamp(19px,3.2vh,32px);margin-right:auto!important}
.ebda-head button{padding:0 16px}
.ebda-saved{color:#b9ad93;font-size:13px}
.ebda-saved[data-bad]{color:#ff9c8a}
.ebda-body{display:grid;flex:1 1 auto;grid-template-columns:minmax(0,1fr) clamp(218px,25vw,310px);gap:clamp(8px,1.2vw,18px);
  width:100%;max-width:1160px;max-height:660px;margin:0 auto;min-height:0}
.ebda-lanes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;min-height:0}
.ebda-lane{display:flex;flex-direction:column;gap:5px;min-width:0;padding:6px 8px 8px;border-radius:12px;background:#1f1a15}
.ebda-lane h3{font-size:clamp(15px,1.5vw,21px);text-align:center}
.ebda-road{display:flex;flex:1;flex-direction:column;justify-content:space-evenly;gap:4px;min-height:148px;padding:4px 10%;
  background:linear-gradient(90deg,transparent 14%,#3a3026 14% 86%,transparent 86%)}
.ebda-root .ebda-slot{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:0 4px;border-style:dashed;background:#1b1713;font-size:13px;color:#b9ad93}
.ebda-root .ebda-slot[data-kind]{border-style:solid;border-color:var(--t);background:color-mix(in srgb,var(--t) 24%,#1b1713);color:#f3e6c8}
.ebda-slot svg,.ebda-trap svg{flex:none;width:20px;height:20px;color:var(--t)}
.ebda-wall{flex:none;height:12px;background:repeating-linear-gradient(90deg,#8d8373 0 12px,transparent 12px 20px) top/100% 5px no-repeat,linear-gradient(#8d8373,#8d8373) bottom/100% 7px no-repeat}
.ebda-row{display:flex;flex:none;align-items:center;gap:4px}
.ebda-row span{flex:1;min-width:0;text-align:center;line-height:1.1}
.ebda-row b{display:block;font-size:18px;font-variant-numeric:tabular-nums}
.ebda-row small{display:block;overflow:hidden;font-size:12px;color:#d3c7ac;text-overflow:ellipsis;white-space:nowrap}
.ebda-root .ebda-step{flex:none;width:44px;padding:0;font-size:22px}
.ebda-lane[data-stance=sally] .ebda-guards{order:1}
.ebda-lane[data-stance=sally] .ebda-wall{order:2}
.ebda-lane[data-stance=sally] .ebda-callers{order:3}
.ebda-side{display:flex;flex-direction:column;gap:clamp(5px,1.4vh,14px);min-width:0;min-height:0}
.ebda-stances{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ebda-note{color:#d3c7ac;font-size:13px;line-height:1.25;text-wrap:pretty}
.ebda-side h3{display:flex;justify-content:space-between;gap:8px;font-size:clamp(15px,1.4vw,19px)}
.ebda-side h3 span{white-space:nowrap;font:600 14px/1.3 "Avenir Next","Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
.ebda-root .ebda-trap{display:flex;align-items:center;gap:10px;width:100%;padding:3px 10px;text-align:left}
.ebda-root .ebda-trap[aria-pressed=true]{border-color:var(--t);background:color-mix(in srgb,var(--t) 24%,#1b1713)}
.ebda-trap small{display:block;font-weight:400;font-size:12px;color:#d3c7ac}
.ebda-reports{display:grid;flex:1 1 auto;grid-template-columns:clamp(220px,30vw,340px) minmax(0,1fr);gap:clamp(10px,1.6vw,24px);
  width:100%;max-width:1160px;margin:0 auto;min-height:0}
.ebda-list{display:flex;flex-direction:column;gap:6px;min-height:0;overflow:auto;overscroll-behavior:contain;padding:2px}
.ebda-root .ebda-item{display:grid;flex:none;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:7px 12px;text-align:left}
.ebda-item small{font-weight:400;color:#d3c7ac}
.ebda-item em{font-style:normal;color:var(--r)}
.ebda-item[data-new] b::after{content:"";display:inline-block;width:8px;height:8px;margin-left:7px;border-radius:50%;background:#ffd166}
.ebda-root [data-held="1"]{--r:#9fdc8c}
.ebda-root [data-held="0"]{--r:#ff9c8a}
.ebda-detail{display:flex;flex-direction:column;gap:clamp(6px,1.6vh,16px);min-height:0;overflow:auto;padding-right:4px}
.ebda-detail h3{font-size:clamp(19px,2.2vw,30px);color:var(--r)}
.ebda-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebda-facts div{padding:6px 10px;border-radius:10px;background:#1f1a15}
.ebda-facts dt{font-size:12px;color:#d3c7ac}
.ebda-facts dd{font-weight:600;font-size:clamp(14px,1.4vw,19px);font-variant-numeric:tabular-nums}
.ebda-log{display:grid;gap:3px;padding:0;list-style:none}
.ebda-log li{display:grid;grid-template-columns:44px minmax(0,1fr);gap:8px}
.ebda-log time{color:#b9ad93;font-variant-numeric:tabular-nums;text-align:right}
.ebda-empty{align-self:center;max-width:44ch;margin:auto!important;color:#d3c7ac;text-align:center;text-wrap:pretty}
@media (max-height:480px){
  .ebda-side{gap:4px}
  .ebda-root .ebda-trap{padding:1px 10px}
  .ebda-stances + .ebda-note{font-size:12px;line-height:1.2}
  .ebda-road{padding-top:0;padding-bottom:0;min-height:138px}
}
@media (orientation:portrait) and (max-width:700px){
  .ebda-head{flex-wrap:wrap}
  .ebda-head h2{width:100%}
  .ebda-body,.ebda-reports{flex:none;grid-template-columns:minmax(0,1fr);max-height:none}
  .ebda-lanes{gap:5px}
  .ebda-lane{padding:6px 4px}
  .ebda-row{flex-wrap:wrap;justify-content:center}
  .ebda-row span{order:-1;flex:0 0 100%}
}
`

export function addStyles(): void {
  if (document.getElementById('ebda-css')) return
  const s = document.createElement('style')
  s.id = 'ebda-css'
  s.textContent = CSS
  document.head.append(s)
}
