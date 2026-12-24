// The stations' own CSS, prefix `ebcs-`: the button and prompts in the city, the drawer, the studio, the short message.
const CSS = `
.ebcs-open,.ebcs-near button,.ebcs-drawer button{min-height:44px;border:1px solid rgba(243,230,200,.4);border-radius:10px;background:rgba(20,17,14,.78);color:#f3e6c8;
  font:600 14px/1.15 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
:is(.ebcs-open,.ebcs-near button,.ebcs-drawer button):hover{border-color:#f3e6c8}
:is(.ebcs-open,.ebcs-near button,.ebcs-drawer button):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebcs-open[hidden],.ebcs-near[hidden],.ebcs-drawer[hidden],.ebcs-say[hidden]{display:none!important}
.ebcs-open{position:absolute;z-index:2;left:max(10px,env(safe-area-inset-left));top:calc(64px + env(safe-area-inset-top,0px));display:flex;align-items:center;gap:8px;padding:4px 14px}
.ebcs-open::before{content:"";width:14px;height:10px;border-block:2px solid currentColor;background:linear-gradient(currentColor,currentColor) 0 50%/100% 2px no-repeat}
.ebcs-near{position:absolute;z-index:2;left:50%;bottom:calc(80px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);display:flex;gap:8px;max-width:calc(100vw - 20px)}
.ebcs-near button{padding:4px 14px;border-color:rgba(255,226,160,.6);border-radius:22px;white-space:nowrap}
.ebcs-near kbd{margin-right:7px;padding:1px 6px;border:1px solid rgba(255,226,160,.5);border-radius:5px;font:inherit;font-size:12px}
@media (pointer:coarse){.ebcs-near kbd{display:none}}
.ebct-root:has(.ebcs-near:not([hidden])) .ebct-hint{display:none}
.ebct-building :is(.ebcs-open,.ebcs-near),.ebct-defend :is(.ebcs-open,.ebcs-near),.ebct-root:has(.ebct-veil:not(.gone)) .ebcs-open{display:none!important}
/* on the left, under the button: its usual corner has the compass */
.ebcs-touring .ebtt-card{right:auto;left:max(10px,env(safe-area-inset-left));top:calc(116px + env(safe-area-inset-top,0px))}
/* the tour and the guide for new players say the same things: one at a time */
.ebcs-touring :is(.ebgd-hint,.ebgd-mark){display:none!important}
.ebcs-drawer{position:fixed;inset:0;z-index:39;display:flex;justify-content:flex-end;background:rgba(8,7,6,.45);color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif}
.ebcs-drawer *{box-sizing:border-box}
.ebcs-drawer section{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;width:min(440px,100%);height:100%;overflow-y:auto;overscroll-behavior:contain;
  padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) 14px;border-left:2px solid var(--c,#e2b84a);background:rgba(20,17,14,.96)}
.ebcs-drawer header{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ebcs-drawer h2{margin:0;font:600 21px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebcs-drawer header button{padding:4px 14px}
.ebcs-list{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ebcs-list button{padding:8px 11px;text-align:left}
.ebcs-list small{display:block;margin-top:3px;font-weight:400;font-size:12.5px;line-height:1.25;color:#cfc1a0}
.ebcs-list button[aria-disabled=true]{opacity:.6}
@media (max-width:480px){.ebcs-drawer section{border-left:0}}
.ebcs-studio{position:fixed;inset:0;z-index:39;overflow:hidden;background:#14110e;touch-action:none}
.ebcs-studio canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ebcs-say{position:fixed;z-index:42;left:50%;top:calc(66px + env(safe-area-inset-top,0px));transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:min(560px,calc(100vw - 24px));margin:0;
  padding:9px 16px;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(20,17,14,.94);color:#f3e6c8;font:600 14px/1.35 "Avenir Next","Segoe UI",sans-serif;text-align:center;text-wrap:pretty;pointer-events:none}
/* what the panel's two doors open would lie over a city that goes on */
.ebcs-over :is(.ebs-character,.ebs-faction){display:none}
/* the game's own settings lie under the city: over it while a station has them open */
.ebcs-over #ebs-settings-overlay{z-index:41}
.ebcs-over #ebs-settings-overlay[data-ebcs=away]{display:none}
@media (max-width:560px) and (orientation:portrait){
  .ebcs-open{top:calc(112px + env(safe-area-inset-top,0px))}
  .ebct-root:not(.ebcs-touring):has(.ebgd-root:not([hidden]) .ebgd-hint:not([hidden])) .ebcs-open{top:calc(250px + env(safe-area-inset-top,0px))}
  /* (a long name makes the city's own prompt two lines high here) */
  .ebcs-near{bottom:calc(104px + env(safe-area-inset-bottom,0px))}
  .ebcs-touring .ebtt-card{top:calc(164px + env(safe-area-inset-top,0px))}
  .ebcs-say{top:calc(112px + env(safe-area-inset-top,0px))}
}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStationStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebcs-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
