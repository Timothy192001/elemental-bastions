// The trading screen's own CSS (prefix ebmk-), put into the page once.
const CSS = `
.ebmk-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);
  padding:max(8px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.2vw,16px)/1.35 "Avenir Next","Segoe UI",sans-serif;background:linear-gradient(color-mix(in srgb,var(--c) 15%,#14110e),#14110e 55%);
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebmk-root *{box-sizing:border-box}
.ebmk-root [hidden],.ebmk-root[hidden]{display:none}
.ebmk-root svg{display:block;width:100%;height:100%}
.ebmk-head,.ebmk-tabs,.ebmk-main,.ebmk-say{width:100%;max-width:1160px;margin:0 auto}
.ebmk-head{display:flex;flex:none;align-items:center;gap:8px 18px}
.ebmk-title{min-width:0;margin-right:auto}
.ebmk-title h2,.ebmk-main h3{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15;text-wrap:balance}
.ebmk-title h2{font-size:clamp(19px,3.1vh,30px)}
.ebmk-title p{margin:0;color:#d3c7ac}
.ebmk-purse{display:flex;gap:clamp(8px,1.2vw,18px);margin:0}
.ebmk-purse div{display:flex;align-items:center;gap:5px;font-weight:600;font-variant-numeric:tabular-nums}
.ebmk-purse dt{width:21px;height:21px}
.ebmk-purse dd{margin:0}
.ebmk-root button{min-height:44px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:transparent;color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebmk-root button:hover:enabled{border-color:#f3e6c8}
.ebmk-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmk-root button:disabled{opacity:.6;cursor:default}
.ebmk-root .ebmk-back{flex:none;padding:0 18px;font-size:15px}
.ebmk-tabs{display:grid;flex:none;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}
.ebmk-root .ebmk-tabs button{display:flex;align-items:center;justify-content:center;gap:7px;min-width:0;padding:4px 6px;text-align:left}
.ebmk-tabs i{flex:none;width:22px;height:22px;color:color-mix(in srgb,var(--c) 45%,#f3e6c8)}
.ebmk-root .ebmk-tabs button[aria-selected=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 32%,#1b1713)}
.ebmk-main{display:grid;flex:1 1 0;grid-template-columns:minmax(0,1fr) clamp(272px,32%,372px);gap:clamp(8px,1.2vw,18px);min-height:0}
.ebmk-list{min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:3px 3px 12px}
.ebmk-list:focus-visible{outline:none}
.ebmk-list h3{margin:0 0 8px;font-size:clamp(16px,1.6vw,20px)}
.ebmk-list section+section{margin-top:16px}
.ebmk-list p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebmk-wares{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,228px),1fr));gap:8px}
.ebmk-root .ebmk-ware{display:grid;grid-template-columns:44px minmax(0,1fr);gap:2px 11px;align-items:center;padding:9px 12px 9px 10px;border-color:transparent;border-radius:12px;background:#211b16;text-align:left}
.ebmk-ware i{grid-row:1/3;width:44px;height:44px;color:var(--tint)}
.ebmk-ware b{overflow:hidden;font-size:1.03rem;line-height:1.2}
.ebmk-ware span{display:flex;align-items:center;gap:5px;color:#d3c7ac;font-weight:500;font-variant-numeric:tabular-nums}
.ebmk-ware span em{margin-left:auto;font-style:normal}
.ebmk-coin{flex:none;display:inline-block;width:17px;height:17px;vertical-align:-3px}
.ebmk-root .ebmk-ware[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 24%,#211b16)}
.ebmk-ware.out i,.ebmk-ware.out b{opacity:.55}
.ebmk-banners{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.ebmk-root .ebmk-flag{display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0;padding:10px 6px;border-color:transparent;border-radius:12px;background:#211b16}
.ebmk-root .ebmk-flag[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 24%,#211b16)}
.ebmk-flag canvas{width:auto;max-width:78%;height:clamp(92px,28vh,250px)}
.ebmk-flag span{color:#d3c7ac;font-weight:500}
.ebmk-side{display:flex;flex-direction:column;gap:clamp(5px,1.2vh,12px);min-height:0;overflow:auto;overscroll-behavior:contain;padding:clamp(10px,2vh,20px) clamp(12px,1.4vw,20px);border-radius:14px;background:#211b16}
.ebmk-side h3{font-size:clamp(17px,1.7vw,22px)}
.ebmk-side p{margin:0;color:#d3c7ac;text-wrap:pretty}
.ebmk-side .ebmk-art{flex:0 1 auto;align-self:center;width:clamp(56px,17vh,120px);height:clamp(56px,17vh,120px);color:var(--tint)}
.ebmk-side canvas{flex:0 1 auto;align-self:center;height:clamp(96px,32vh,300px);width:auto}
.ebmk-ways{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ebmk-root .ebmk-ways button[aria-pressed=true]{border-color:var(--c);background:color-mix(in srgb,var(--c) 32%,#1b1713)}
.ebmk-step{display:grid;grid-template-columns:48px minmax(0,1fr) 48px auto;align-items:center;gap:6px;margin-top:auto}
.ebmk-step output{text-align:center;font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}
.ebmk-root .ebmk-step button{font-size:20px}
.ebmk-root .ebmk-step .ebmk-most{padding:0 12px;font-size:14px}
.ebmk-root .ebmk-do{display:flex;flex:none;align-items:center;justify-content:center;gap:7px;width:100%;min-height:52px;border:0;background:color-mix(in srgb,var(--c) 62%,#f3e6c8);color:#14110e;font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
.ebmk-root .ebmk-do:disabled{background:#3a332b;color:#cbbfa3;opacity:1}
.ebmk-do .ebmk-coin{width:21px;height:21px}
.ebmk-say{flex:none;min-height:1.4em;color:#f3e6c8;text-wrap:pretty}
.ebmk-say[data-tone=bad]{color:#ffb4a3}
.ebmk-ledger{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ebmk-ledger th{padding:0 8px 5px 0;color:#d3c7ac;font-weight:500;text-align:left}
.ebmk-ledger td{padding:7px 8px 7px 0;border-top:1px solid rgba(243,230,200,.13);vertical-align:top}
.ebmk-ledger td:last-child,.ebmk-ledger th:last-child{padding-right:0;text-align:right;white-space:nowrap}
.ebmk-pack{display:grid;gap:9px;margin:0;padding:0;list-style:none}
.ebmk-pack li{display:grid;grid-template-columns:30px minmax(0,1fr) auto;align-items:center;gap:10px}
.ebmk-pack i{width:30px;height:30px;color:var(--tint)}
@media (max-width:900px){
  .ebmk-root .ebmk-tabs button{gap:5px;padding:4px;font-size:12.5px}
  .ebmk-tabs i{width:18px;height:18px}
  .ebmk-title p{display:none}
}
@media (max-height:430px){
  .ebmk-root{gap:5px}
  .ebmk-title{display:flex;align-items:baseline;gap:14px}
  .ebmk-title p{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .ebmk-side{display:grid;grid-template-columns:56px minmax(0,1fr);align-content:start;align-items:center;gap:6px 11px;padding:9px 12px}
  .ebmk-side>*{grid-column:1/3}
  .ebmk-side .ebmk-art{grid-column:1;width:52px;height:52px}
  .ebmk-side canvas{grid-column:1;grid-row:1/3;width:56px;height:90px}
  .ebmk-side h3{grid-column:2;font-size:17px}
  .ebmk-side canvas~p:not(.ebmk-why){grid-column:2}
  .ebmk-step{margin-top:0}
  .ebmk-root .ebmk-do{min-height:46px}
}
@media (max-width:700px) and (orientation:portrait){
  .ebmk-head{flex-wrap:wrap}
  .ebmk-title p{display:block}
  .ebmk-purse{order:3;width:100%}
  .ebmk-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}
  .ebmk-main{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
  .ebmk-side{max-height:46vh}
  .ebmk-side .ebmk-art{display:none}
  .ebmk-side canvas{height:110px}
  .ebmk-banners{grid-template-columns:1fr 1fr}
}
`

export function addStyles(): void {
  if (document.getElementById('ebmk-css')) return
  const s = document.createElement('style')
  s.id = 'ebmk-css'
  s.textContent = CSS
  document.head.append(s)
}
