// The wall customizer's look (prefix ebwc-).
const CSS = `
.ebwc-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(320px,1fr);
  color:#f3e6c8;font:400 15px/1.3 "Avenir Next","Segoe UI",sans-serif;background:#1a1713;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebwc-root *{box-sizing:border-box}
.ebwc-root[hidden],.ebwc-root [hidden]{display:none}
.ebwc-root button{font:inherit;font-weight:600;color:inherit;min-height:44px;min-width:44px;padding:0 13px;border:1px solid rgba(243,230,200,.24);border-radius:8px;background:transparent;cursor:pointer;touch-action:manipulation}
.ebwc-root button:hover:enabled{border-color:rgba(243,230,200,.55)}
.ebwc-root button:disabled{opacity:.38;cursor:default}
.ebwc-root button[aria-pressed=true],.ebwc-root button[aria-selected=true]{border-color:#e2b659;background:rgba(226,182,89,.17)}
.ebwc-root :focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebwc-stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:#8fa0ab}
.ebwc-view{position:absolute;inset:0}
.ebwc-none{position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;color:#1a1713}
.ebwc-bases{position:absolute;left:max(10px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom));display:flex;gap:6px}
.ebwc-root .ebwc-bases button{background:rgba(26,23,19,.78)}
.ebwc-root .ebwc-bases button[aria-pressed=true]{background:#e2b659;color:#1a1713}
.ebwc-side{display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) 16px}
.ebwc-head{display:flex;align-items:center;gap:6px}
.ebwc-head h2{flex:1;min-width:0;margin:0;font:600 clamp(19px,2vw,27px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebwc-root .ebwc-icon{padding:0;display:grid;place-items:center}
.ebwc-icon svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ebwc-tabs{display:flex;gap:5px;flex:none;margin:-4px;padding:4px;overflow-x:auto;overscroll-behavior:contain;scrollbar-width:none}
.ebwc-tabs::-webkit-scrollbar{display:none}
.ebwc-root .ebwc-tabs button{flex:1 0 auto;padding:0 6px}
.ebwc-panel{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 8px;scrollbar-color:#6b604c transparent;scrollbar-width:thin}
.ebwc-panel h3{margin:14px 0 7px;font-size:15px;font-weight:600;color:#d3c7ac}
.ebwc-panel section:first-child>h3{margin-top:2px}
.ebwc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:7px}
.ebwc-root .ebwc-tile{display:flex;flex-direction:column;align-items:center;gap:5px;min-height:88px;padding:7px 4px 6px;font-size:13px;font-weight:500;line-height:1.15;text-align:center}
.ebwc-tile svg{width:46px;height:46px;flex:none}
.ebwc-list{display:grid;gap:7px}
.ebwc-root .ebwc-row{display:grid;grid-template-columns:84px 1fr;align-items:center;gap:12px;min-height:66px;padding:6px 10px 6px 6px;text-align:left}
.ebwc-row canvas,.ebwc-row .ebwc-chips{display:block;width:84px;height:54px;border-radius:5px;overflow:hidden}
.ebwc-row canvas{object-fit:cover}
.ebwc-row b{display:block;font-weight:600}
.ebwc-row small{display:block;margin-top:2px;font-size:13px;font-weight:400;color:#d3c7ac}
.ebwc-row .ebwc-chips{display:grid;grid-template-columns:2fr 1fr 1fr}
.ebwc-dyes{display:flex;flex-wrap:wrap;gap:7px}
.ebwc-root .ebwc-dye{display:flex;align-items:center;gap:8px;padding:0 12px 0 8px;font-size:14px;font-weight:500}
.ebwc-dye i{width:26px;height:26px;border-radius:6px;background:var(--dye);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.ebwc-foot{display:flex;align-items:center;gap:12px}
.ebwc-foot p{flex:1;min-width:0;margin:0;color:#d3c7ac}
.ebwc-foot p.ebwc-bad{color:#f2a279}
.ebwc-root .ebwc-done{min-width:130px;border-color:#e2b659;background:#e2b659;color:#1a1713;font-weight:700}
.ebwc-root .ebwc-done:hover:enabled{border-color:#f0cc7d;background:#f0cc7d}
@media (max-height:480px){.ebwc-side{gap:6px}.ebwc-root{font-size:14px}}
@media (orientation:portrait) and (max-width:760px){
  .ebwc-root{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,.8fr) minmax(0,1fr)}
  .ebwc-side{padding:10px 16px max(10px,env(safe-area-inset-bottom))}
}
`

export function addWallCustomStyles(): void {
  if (document.getElementById('ebwc-css')) return
  const s = document.createElement('style')
  s.id = 'ebwc-css'
  s.textContent = CSS
  document.head.append(s)
}
