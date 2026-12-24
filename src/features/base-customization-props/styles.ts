// The panel's own CSS, prefix `ebcu-`.
const CSS = `
.ebcu-open,.ebcu-layer button{box-sizing:border-box;min-height:44px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78);color:#f3e6c8;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
:is(.ebcu-open,.ebcu-layer button):hover{border-color:#f3e6c8}
:is(.ebcu-open,.ebcu-layer button):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebcu-open[hidden],.ebcu-layer[hidden],.ebcu-layer [hidden]{display:none!important}
/* under Stations */
.ebcu-open{position:absolute;z-index:2;left:max(10px,env(safe-area-inset-left));top:calc(116px + env(safe-area-inset-top,0px));display:flex;align-items:center;gap:8px;padding:4px 14px}
.ebcu-open::before{content:"";width:10px;height:14px;background:currentColor;clip-path:polygon(0 0,100% 0,100% 100%,50% 72%,0 100%)}
:is(.ebct-building,.ebct-defend,.ebcs-touring) .ebcu-open,.ebct-root:has(.ebct-veil:not(.gone)) .ebcu-open{display:none!important}
/* while a pad is dressed, nothing of the walk is in the picture */
.ebcu-on :is(.ebct-top,.ebct-hint,.ebwk-prompt,.ebcs-open,.ebcs-near,.ebdt-near,.ebcu-open,.ebgd-root,.ebnv-hud){visibility:hidden!important}
.ebcu-layer{position:absolute;inset:0;z-index:4;touch-action:none}
.ebcu-panel{box-sizing:border-box;position:absolute;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:7px;width:min(350px,44vw);
  max-height:calc(100% - 20px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:10px 12px;border:1px solid rgba(243,230,200,.35);border-radius:12px;
  background:rgba(20,17,14,.92);color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebcu-panel header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ebcu-panel h2{margin:0;font:600 19px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebcu-panel h2 small{display:block;margin-top:2px;font:400 12.5px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0;overflow-wrap:anywhere}
.ebcu-panel header button,.ebcu-foot button{padding:4px 14px}
.ebcu-pads{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ebcu-pads button{padding:3px 5px;font-size:12.5px}
.ebcu-kinds{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}
.ebcu-styles{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ebcu-styles button{padding:3px 8px 3px 12px;border-left:5px solid var(--c);text-align:left}
.ebcu-layer button[aria-pressed=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebcu-layer .ebcu-styles button[aria-pressed=true]{border-left-color:var(--c)}
.ebcu-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ebcu-foot button:disabled{opacity:.45;cursor:default}
.ebcu-foot p{margin:0;font-size:13px;color:#cfc1a0;text-wrap:pretty}
.ebcu-foot p.bad{color:#ffb39a}
@media (max-width:560px) and (orientation:portrait){
  .ebcu-open{top:calc(164px + env(safe-area-inset-top,0px))}
  .ebct-root:not(.ebcs-touring):has(.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])) .ebcu-open{top:calc(302px + env(safe-area-inset-top,0px))}
  .ebcu-panel{left:10px;right:10px;width:auto}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebcu-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
