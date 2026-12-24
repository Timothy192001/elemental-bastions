// The shop sheet's CSS, prefix `ebdm-`. Upright it rises from the bottom, sideways and on a computer it stands on the
// right, and the counter stays in the picture beside it.
const CSS = `
.ebdm-layer{position:absolute;outline:none;inset:0;z-index:4;touch-action:none;color:#f3e6c8;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif}
.ebdm-layer[hidden],.ebdm-layer [hidden]{display:none!important}
.ebdm-layer *{box-sizing:border-box}
/* at the counter nothing of the walk is in the picture */
.ebdm-on>:not(canvas):not(.ebdm-layer){visibility:hidden!important}
.ebdm-sheet{position:absolute;display:flex;flex-direction:column;gap:8px;top:max(10px,env(safe-area-inset-top));bottom:max(10px,env(safe-area-inset-bottom));right:max(10px,env(safe-area-inset-right));
  width:min(480px,54vw);height:fit-content;max-height:calc(100% - 20px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px));margin:auto 0;padding:10px 12px;border:1px solid color-mix(in srgb,var(--c) 60%,transparent);border-radius:14px;background:rgba(20,17,14,.94);box-shadow:0 10px 40px rgba(0,0,0,.45)}
.ebdm-sheet button{min-height:44px;border:1px solid rgba(243,230,200,.3);border-radius:10px;background:rgba(255,244,220,.05);color:#f3e6c8;font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;
  touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebdm-sheet button:hover{border-color:#f3e6c8}
.ebdm-sheet button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebdm-sheet header{display:flex;align-items:center;gap:8px}
.ebdm-sheet h2{flex:1;min-width:0;margin:0;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebdm-sheet h2 small{display:block;margin-top:3px;font:400 12.5px/1.2 "Avenir Next","Segoe UI",sans-serif;color:#cfc1a0}
.ebdm-coins{display:flex;align-items:center;gap:6px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebdm-coins::before{content:"";width:14px;height:14px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#d99a26 70%);box-shadow:inset 0 0 0 1.5px #a86f12}
.ebdm-sheet header button{padding:4px 14px}
.ebdm-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ebdm-list{--r:80px;flex:0 1 calc(var(--r)*3 + 14px);min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:var(--r);gap:7px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin}
.ebdm-list .ebdm-empty{grid-area:1/1/4/3;align-self:center;margin:0 10px;text-align:center;color:#cfc1a0;text-wrap:pretty}
.ebdm-sheet .ebdm-ware{position:relative;display:grid;grid-template-columns:38px minmax(0,1fr);align-items:center;gap:2px 9px;padding:6px 9px;text-align:left}
.ebdm-sheet .ebdm-ware:focus-visible{outline-offset:-3px}
.ebdm-ware svg{grid-row:1/3;width:38px;height:38px;padding:6px;border-radius:9px;background:color-mix(in srgb,var(--s) 30%,#17130f);color:color-mix(in srgb,var(--s) 65%,#fff);fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
.ebdm-ware b{align-self:end;font-weight:600;overflow-wrap:anywhere}
.ebdm-ware i{align-self:start;font-style:normal;font-weight:400;font-size:12.5px;color:#cfc1a0}
.ebdm-ware i em{font-style:normal;font-weight:700;color:#f1ce88}
.ebdm-ware i s{margin-left:4px;opacity:.7}
.ebdm-ware[data-state=short] i em{color:#e59a80}
.ebdm-ware:is([data-state=sold],[data-state=owned],[data-state=worn]) svg{opacity:.55}
.ebdm-ware u{position:absolute;top:-1px;right:-1px;padding:2px 7px;border-radius:0 9px 0 8px;background:var(--c);color:#17110a;font:700 11px/1.3 system-ui,sans-serif;text-decoration:none}
.ebdm-sheet button[aria-pressed=true]{border-color:#ffe2a9;background:rgba(241,206,136,.2)}
.ebdm-foot{display:flex;align-items:center;gap:10px;min-height:44px}
.ebdm-foot p{flex:1;margin:0;font-size:13px;color:#e3d6b6;text-wrap:pretty}
.ebdm-foot p.bad{color:#ffb39a}
.ebdm-sheet .ebdm-main{flex:0 0 auto;min-width:112px;max-width:46%;padding:4px 14px;border-color:#ffe2a9;background:#f1ce88;color:#21180c}
.ebdm-sheet .ebdm-main:disabled{border-color:rgba(243,230,200,.3);background:none;color:#cfc1a0;cursor:default}
@media (max-width:560px),(orientation:portrait){
  .ebdm-sheet{top:auto;left:max(8px,env(safe-area-inset-left));right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));width:auto;max-width:560px;margin:0 auto}
  .ebdm-list{--r:66px}
}
@media (max-height:460px){
  .ebdm-sheet{gap:6px;padding:7px 10px}
  .ebdm-list{--r:clamp(50px,calc((100vh - 200px)/3),64px);flex-basis:calc(var(--r)*3 + 12px);gap:6px}
}
@media (prefers-reduced-motion:no-preference){.ebdm-sheet{animation:ebdm-in .18s ease-out}}
@keyframes ebdm-in{from{opacity:0;transform:translateY(12px)}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebdm-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
