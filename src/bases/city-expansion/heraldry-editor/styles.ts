// The heraldry editor's look (prefix ebhe-).
const CSS = `
.ebhe-root{position:fixed;inset:0;z-index:40;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,.82fr) minmax(0,1fr);
  color:#f3e6c8;font:400 15px/1.3 "Avenir Next","Segoe UI",sans-serif;background:#1a1713;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebhe-root *{box-sizing:border-box}
.ebhe-root[hidden],.ebhe-root [hidden]{display:none}
.ebhe-root button,.ebhe-root input{font:inherit;color:inherit}
.ebhe-root button{min-height:44px;min-width:44px;padding:0 13px;border:1px solid rgba(243,230,200,.24);border-radius:8px;background:transparent;font-weight:600;cursor:pointer;touch-action:manipulation}
.ebhe-root button:hover:enabled{border-color:rgba(243,230,200,.55)}
.ebhe-root button:disabled{opacity:.38;cursor:default}
.ebhe-root button[aria-pressed=true],.ebhe-root button[aria-selected=true]{border-color:#e2b659;background:rgba(226,182,89,.17)}
.ebhe-root :focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebhe-stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:#8fa0ab}
.ebhe-view{position:absolute;inset:0}
.ebhe-view>canvas.ebhe-flat{display:block;width:100%;height:100%;object-fit:contain;padding:12px 12px 68px}
.ebhe-kinds{position:absolute;left:max(10px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom));display:flex;gap:6px}
.ebhe-root .ebhe-kinds button{background:rgba(26,23,19,.78)}
.ebhe-root .ebhe-kinds button[aria-pressed=true]{background:#e2b659;color:#1a1713}
.ebhe-side{display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;
  padding:max(10px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) 16px}
.ebhe-head{display:flex;align-items:center;gap:6px}
.ebhe-head h2{flex:1;min-width:0;margin:0;font:600 clamp(19px,2vw,27px)/1.15 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebhe-root .ebhe-icon{padding:0;display:grid;place-items:center}
.ebhe-icon svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ebhe-tabs{display:flex;gap:6px}
.ebhe-tabs button{flex:1;padding:0 4px}
.ebhe-panel{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;padding:2px 2px 8px;scrollbar-color:#6b604c transparent;scrollbar-width:thin}
.ebhe-panel h3{margin:14px 0 7px;font-size:15px;font-weight:600;color:#d3c7ac}
.ebhe-panel>h3:first-child,.ebhe-slots+h3{margin-top:4px}
.ebhe-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:7px}
.ebhe-root .ebhe-tile{display:flex;flex-direction:column;align-items:center;gap:4px;min-height:84px;padding:7px 3px 6px;font-size:13px;font-weight:500;line-height:1.1;text-align:center}
.ebhe-tile svg{width:46px;height:46px;flex:none}
.ebhe-slots{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin-bottom:12px}
.ebhe-root .ebhe-slot{display:flex;flex-direction:column;align-items:center;gap:5px;padding:7px 4px;font-size:14px}
.ebhe-slot i{display:block;width:100%;max-width:64px;height:20px;border-radius:4px;background:var(--dye);box-shadow:inset 0 0 0 1px rgba(255,255,255,.22)}
.ebhe-dyes{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:7px}
.ebhe-root .ebhe-dye{position:relative;height:46px;padding:0;border:0;border-radius:8px;background:var(--dye);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.ebhe-root .ebhe-dye.ebhe-metal{background:linear-gradient(135deg,color-mix(in srgb,var(--dye) 72%,#fff) 8%,var(--dye) 40%,color-mix(in srgb,var(--dye) 58%,#000) 62%,var(--dye) 90%)}
.ebhe-root .ebhe-dye[aria-pressed=true]{background:var(--dye);box-shadow:0 0 0 2px #1a1713,0 0 0 4px #f3e6c8}
.ebhe-mix{display:flex;align-items:center;gap:10px;margin-top:12px;min-height:44px}
.ebhe-mix input{width:62px;height:44px;padding:3px;border:1px solid rgba(243,230,200,.3);border-radius:8px;background:transparent;cursor:pointer}
.ebhe-slide{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:14px;min-height:44px;margin-top:10px}
.ebhe-slide input{width:100%;height:44px;margin:0;accent-color:#e2b659;touch-action:none}
.ebhe-code{display:flex;gap:7px}
.ebhe-code input{flex:1;min-width:0;height:44px;padding:0 10px;border:1px solid rgba(243,230,200,.3);border-radius:8px;background:#100e0b;font-size:16px;user-select:text;-webkit-user-select:text}
.ebhe-note{min-height:20px;margin:0;color:#f2c879}
.ebhe-foot{display:flex;gap:8px}
.ebhe-foot button{flex:1}
.ebhe-root .ebhe-save{flex:1.6;border-color:#e2b659;background:#e2b659;color:#1a1713;font-weight:700}
.ebhe-root .ebhe-save:hover:enabled{border-color:#f0cc7d;background:#f0cc7d}
@media (max-height:480px){.ebhe-side{gap:6px}.ebhe-note{min-height:0}.ebhe-note:empty{display:none}}
@media (orientation:portrait) and (max-width:760px){
  .ebhe-root{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,.72fr) minmax(0,1fr)}
  .ebhe-kinds{left:16px;bottom:10px}
  .ebhe-side{padding:10px 16px max(10px,env(safe-area-inset-bottom))}
}
`

export function addHeraldryStyles(): void {
  if (document.getElementById('ebhe-css')) return
  const s = document.createElement('style')
  s.id = 'ebhe-css'
  s.textContent = CSS
  document.head.append(s)
}
