// The campaign map's own CSS (prefix ebsc-), put into the page once.
const CSS = `
.ebsc-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);overflow:hidden;
  padding:max(8px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));
  color:#f3e6c8;font:400 clamp(13px,1.15vw,16px)/1.35 "Avenir Next","Segoe UI",sans-serif;background:#14110e;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebsc-root *{box-sizing:border-box}
.ebsc-root [hidden],.ebsc-root[hidden]{display:none}
.ebsc-root p,.ebsc-root h2,.ebsc-root h3,.ebsc-root ul,.ebsc-root dl,.ebsc-root dd{margin:0;padding:0}
.ebsc-root ul{list-style:none}
.ebsc-root h2,.ebsc-root h3{font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15}
.ebsc-head,.ebsc-say,.ebsc-body,.ebsc-looks{width:100%;max-width:1240px;margin:0 auto}
.ebsc-head{display:flex;flex:none;align-items:center;gap:8px 12px}
.ebsc-head h2{font-size:clamp(19px,3.2vh,32px)}
.ebsc-total{display:flex;align-items:center;gap:6px;margin-right:auto!important;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.ebsc-root button{color:inherit;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebsc-head button,.ebsc-looks button{min-height:44px;padding:4px 16px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:transparent}
.ebsc-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebsc-say{flex:none;padding:7px 12px!important;border-radius:8px;background:#2a231b}
.ebsc-say:empty{display:none}
.ebsc-star{display:block;width:18px;height:18px;fill:#3a332b;stroke:#8d8373;stroke-width:1.2}
.ebsc-star.on{fill:#ffd166;stroke:#ffd166}
.ebsc-lock{display:block;flex:none;width:18px;height:18px;color:#a79b84}
.ebsc-body{display:grid;flex:1 1 0;grid-template-columns:minmax(0,1.45fr) minmax(300px,1fr);gap:clamp(10px,1.4vw,20px);min-height:0}

.ebsc-map{position:relative;min-height:0;border-radius:12px;overflow:hidden;background:#1a2126}
.ebsc-ground{position:absolute;inset:0;width:100%;height:100%}
.ebsc-land{fill:color-mix(in srgb,var(--c) 26%,#211d18);stroke:color-mix(in srgb,var(--c) 60%,#211d18);stroke-width:1.5;vector-effect:non-scaling-stroke}
.ebsc-road{fill:none;stroke:#f3e6c8;stroke-width:3;stroke-linecap:round;vector-effect:non-scaling-stroke}
.ebsc-road[data-state=open]{stroke-dasharray:1 8}
.ebsc-road[data-state=locked]{stroke-dasharray:1 8;opacity:.28}
.ebsc-home,.ebsc-region,.ebsc-decor,.ebsc-node{position:absolute;transform:translate(-50%,-50%)}
.ebsc-home{left:50%;top:50%;display:grid;justify-items:center;width:max-content;font-size:12px;font-weight:600}
.ebsc-home svg{width:clamp(30px,min(5vh,4vw),44px)}
.ebsc-region{display:grid;justify-items:center;width:max-content;color:var(--c);font-size:clamp(12px,1.1vw,15px);line-height:1.2;pointer-events:none}
.ebsc-region span{color:#d3c7ac;font-size:12px;font-variant-numeric:tabular-nums}
.ebsc-decor{width:clamp(22px,3vw,40px);color:var(--c);opacity:.3;pointer-events:none}
.ebsc-decor svg{display:block;width:100%}
.ebsc-root .ebsc-node{--s:clamp(44px,min(8vh,5vw),62px);display:grid;justify-items:center;width:var(--s);height:var(--s);padding:0;border:0;background:none}
.ebsc-node.citadel{--s:clamp(48px,min(9.5vh,6vw),74px)!important}
.ebsc-pin{display:grid;place-items:center;width:100%;height:100%;border:2px solid var(--a);border-radius:50%;background:color-mix(in srgb,var(--c) 45%,#14110e);color:#f8efd9}
.ebsc-pin svg{width:62%}
.ebsc-pin .ebsc-lock{width:36%;height:auto}
.ebsc-node[data-state=taken] .ebsc-pin{border-color:#ffd166;background:color-mix(in srgb,var(--c) 78%,#14110e)}
.ebsc-node[data-state=locked] .ebsc-pin{border-color:#5d5446;background:#221d18}
.ebsc-node:hover .ebsc-pin{filter:brightness(1.18)}
.ebsc-node[aria-pressed=true] .ebsc-pin{box-shadow:0 0 0 3px #14110e,0 0 0 6px #f3e6c8}
.ebsc-root .ebsc-node:focus-visible{outline-offset:8px;border-radius:50%}
.ebsc-stars{position:absolute;top:calc(100% - 6px);display:flex;pointer-events:none}
.ebsc-node[aria-pressed=true] .ebsc-stars{top:calc(100% + 5px)}
.ebsc-stars .ebsc-star{width:14px;height:14px;stroke:#14110e;stroke-width:1.5}

.ebsc-panel{display:flex;flex-direction:column;min-width:0;min-height:0;border-radius:12px;overflow:hidden;background:linear-gradient(color-mix(in srgb,var(--c) 24%,#1b1713),#1b1713 70%)}
.ebsc-info{display:flex;flex:1 1 0;flex-direction:column;gap:clamp(6px,1.500vh,14px);min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:clamp(10px,2vh,20px) clamp(12px,1.500vw,22px)}
.ebsc-info>*{flex:none}
.ebsc-info h3{margin-top:-4px;font-size:clamp(20px,2.1vw,29px)}
.ebsc-info p,.ebsc-looks p{color:#d3c7ac;text-wrap:pretty}
.ebsc-info .ebsc-kicker{color:var(--a);font-weight:600}
.ebsc-goals{display:grid;gap:7px}
.ebsc-goals li{display:grid;grid-template-columns:22px 1fr;gap:9px;align-items:start}
.ebsc-goals .ebsc-star{width:22px;height:22px}
.ebsc-goals small{display:block;color:#d3c7ac;font-size:.93em}
.ebsc-goals .won small{color:#ffd166}
.ebsc-info dl{display:grid;gap:4px}
.ebsc-info dl div{display:flex;justify-content:space-between;gap:12px}
.ebsc-info dt{color:#d3c7ac}
.ebsc-info dd{font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.ebsc-foot{flex:none;padding:8px clamp(12px,1.500vw,22px) clamp(10px,1.800vh,18px)}
.ebsc-why{padding-bottom:7px!important;color:#ffd166}
.ebsc-why:empty{display:none}
.ebsc-root .ebsc-go{display:block;width:100%;min-height:clamp(46px,7.500vh,60px);border:0;border-radius:10px;background:#f0733f;color:#14110e;font-size:clamp(17px,1.600vw,21px);font-weight:700}
.ebsc-root .ebsc-go:hover:enabled{filter:brightness(1.1)}
.ebsc-root .ebsc-go:disabled{background:#3a332b;color:#b9ad93;cursor:default}

.ebsc-looks{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding-bottom:8px!important}
.ebsc-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px 20px;margin-top:12px}
.ebsc-looks h3{margin-bottom:8px!important;font-size:clamp(16px,1.600vw,21px)}
.ebsc-looks ul{display:grid;gap:8px}
.ebsc-looks li{display:flex;align-items:center;gap:12px;min-height:60px;padding:8px 12px;border-radius:10px;background:#1f1a15}
.ebsc-looks .locked .ebsc-swatch{opacity:.45}
.ebsc-swatch{display:flex;flex:none;width:44px;height:44px;border-radius:8px;overflow:hidden}
.ebsc-swatch i{flex:1}
.ebsc-name{flex:1;min-width:0}
.ebsc-name b,.ebsc-name small{display:block}
.ebsc-name small{color:#d3c7ac}
.ebsc-looks button[aria-pressed=true]{border-color:#ffd166;background:rgba(255,209,102,.16)}

@media (max-width:700px),(max-height:380px){
  .ebsc-home span{display:none}
}
@media (max-width:700px) and (orientation:portrait){
  .ebsc-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
  .ebsc-head{flex-wrap:wrap}
  .ebsc-region{font-size:12px}
}
`

export function addCampaignStyles(): void {
  if (document.getElementById('ebsc-css')) return
  const s = document.createElement('style')
  s.id = 'ebsc-css'
  s.textContent = CSS
  document.head.append(s)
}
