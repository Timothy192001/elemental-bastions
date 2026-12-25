// The panel's own CSS, prefix `ebqb-`.
const CSS = `
.ebqb-open,.ebqb-layer button{box-sizing:border-box;min-height:44px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78);color:#f3e6c8;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
:is(.ebqb-open,.ebqb-layer button):hover{border-color:#f3e6c8}
:is(.ebqb-open,.ebqb-layer button):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebqb-layer[hidden],.ebqb-layer [hidden],.ebqb-open [hidden]{display:none!important}
/* under Decorate; and under Stations, which the compass (--ebcx-row) moves down on an upright phone */
.ebqb-open{position:absolute;z-index:2;left:max(10px,env(safe-area-inset-left));top:max(168px + env(safe-area-inset-top,0px),var(--ebcx-row,64px) + 52px);display:flex;align-items:center;gap:8px;padding:4px 14px}
.ebqb-open::before{content:"";width:12px;height:14px;background:currentColor;clip-path:polygon(0 0,50% 12%,100% 0,100% 55%,50% 100%,0 55%)}
.ebqb-open b{min-width:18px;box-sizing:border-box;padding:2px 5px;border-radius:9px;background:#f1ce88;color:#21180c;font-size:12px;line-height:14px;text-align:center}
:is(.ebct-building,.ebct-defend,.ebcs-touring,.ebdm-on) .ebqb-open,.ebct-root:has(.ebct-veil:not(.gone)) .ebqb-open,:is(.ebcu-on,.ebem-on,.ebsn-on,.eblr-on) .ebqb-open{display:none!important}
/* while a squad is dressed, nothing of the walk is in the picture */
.ebqb-on>:not(canvas):not(.ebqb-layer){visibility:hidden!important}
.ebqb-layer{position:absolute;inset:0;z-index:4;touch-action:none}
.ebqb-panel{box-sizing:border-box;position:absolute;right:max(10px,env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top,0px));bottom:max(10px,env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:7px;
  width:min(364px,46vw);max-height:640px;margin:auto 0;padding:10px 12px;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(20,17,14,.93);color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebqb-panel header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ebqb-panel h2{margin:0;font:600 19px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebqb-panel h2 small{display:block;margin-top:2px;font:400 12.5px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0;overflow-wrap:anywhere}
.ebqb-panel header button,.ebqb-foot button{padding:4px 14px}
.ebqb-row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.ebqb-row button{padding:3px 5px;font-size:12.5px}
.ebqb-list{flex:1 1 0;min-height:96px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:rgba(243,230,200,.4) transparent}
.ebqb-list h3{margin:8px 0 5px;font:600 13px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0}
.ebqb-list h3:first-child{margin-top:0}
.ebqb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(46px,1fr));gap:6px;padding:2px}
.ebqb-layer .ebqb-grid button{position:relative;height:46px;padding:0;overflow:hidden;background:var(--ebqb-c,rgba(243,230,200,.08))}
.ebqb-grid svg{position:absolute;inset:4px;width:calc(100% - 8px);height:calc(100% - 8px)}
.ebqb-layer .ebqb-grid button[aria-pressed=true]{border:3px solid #ffe2a9;box-shadow:inset 0 0 0 2px #21180c}
.ebqb-layer .ebqb-grid button[aria-disabled=true]{border-style:dashed}
.ebqb-grid button[aria-disabled=true] svg{opacity:.3}
.ebqb-grid i{position:absolute;right:0;bottom:0;padding:2px 5px 1px;border-top-left-radius:7px;background:rgba(20,17,14,.88);color:#f3e6c8;font:600 11.5px/14px "Avenir Next","Segoe UI",sans-serif}
.ebqb-layer .ebqb-row button[aria-pressed=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebqb-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ebqb-foot button:disabled{opacity:.45;cursor:default}
.ebqb-foot p{margin:0;font-size:13px;color:#cfc1a0;text-wrap:pretty}
.ebqb-foot p.bad{color:#ffb39a}
/* the guide for new players reaches this far to the left: only their signs are left beside it */
@media (max-width:950px) and (orientation:landscape){
  .ebct-root:not(.ebcs-touring):has(.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])) :is(.ebqb-open,.ebcu-open){width:44px;padding:0;justify-content:center;gap:0;font-size:0}
  .ebct-root:not(.ebcs-touring):has(.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])) .ebqb-open b{position:absolute;top:-5px;right:-7px}
}
@media (max-width:560px) and (orientation:portrait){
  /* (the compass moves Stations down to where Decorate was: the three stand under each other again) */
  .ebct-root.ebcx-on .ebcu-open{top:calc(var(--ebcx-row) + 52px)!important}
  .ebqb-open{top:calc(216px + env(safe-area-inset-top,0px))}
  .ebcx-on .ebqb-open{top:calc(var(--ebcx-row) + 104px)!important}
  .ebqb-panel{left:10px;right:10px;top:auto;width:auto;height:min(400px,52%);margin:0}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebqb-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
