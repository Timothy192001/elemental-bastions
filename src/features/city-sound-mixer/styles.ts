// The mixer's CSS, prefix `ebmx-`: the round button at the city's right edge, over the one for emotes, and the drawer.
const CSS = `
.ebmx-open,.ebmx-drawer button{box-sizing:border-box;min-width:44px;min-height:44px;margin:0;padding:0;border:1px solid rgba(243,230,200,.45);background:rgba(20,17,14,.84);color:#f3e6c8;font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif;
  cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
:is(.ebmx-open,.ebmx-drawer button):hover{border-color:#f3e6c8}
:is(.ebmx-open,.ebmx-drawer button,.ebmx-drawer input):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebmx-open{position:absolute;z-index:1;right:max(18px,env(safe-area-inset-right));bottom:calc(84px + env(safe-area-inset-bottom,0px));width:44px;height:44px;display:grid;place-items:center;border-radius:50%}
.ebmx-open svg{width:23px;height:23px}
.ebmx-open .ebmx-off,.ebmx-open[data-muted] .ebmx-on{display:none}
.ebmx-open[data-muted] .ebmx-off{display:inline}
.ebmx-open[data-away],.ebmx-open[aria-expanded=true]{visibility:hidden}
/* not while something is built, dressed or chosen, and not behind the loading picture */
:is(.ebct-building,.ebct-manning,.ebcu-on,.ebem-on) :is(.ebmx-open,.ebmx-drawer),.ebct-root:has(.ebct-veil:not(.gone)) .ebmx-open{display:none}
.ebmx-drawer{box-sizing:border-box;position:absolute;z-index:8;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));width:min(350px,calc(100vw - 20px));
  max-height:calc(100% - 20px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:8px 12px;border:1px solid rgba(243,230,200,.4);border-radius:14px;background:#16130f;color:#f3e6c8;
  box-shadow:0 8px 30px rgba(0,0,0,.45);font:600 14px/1.1 "Avenir Next","Segoe UI",sans-serif}
.ebmx-drawer[hidden]{display:none}
.ebmx-drawer header{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.ebmx-drawer h2{flex:1;min-width:0;margin:0;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebmx-drawer button{padding:0 11px;border-radius:10px}
.ebmx-drawer .ebmx-mute{min-width:70px}
.ebmx-drawer .ebmx-mute[aria-pressed=true]{background:#f1ce88;color:#21180c;border-color:#ffe2a9}
.ebmx-drawer .ebmx-shut{padding:0;font-size:22px}
.ebmx-row{display:grid;grid-template-columns:78px 1fr 44px;align-items:center;gap:10px;height:44px}
.ebmx-row output{text-align:right;font-variant-numeric:tabular-nums;color:#ffe3a6}
.ebmx-silent .ebmx-row{opacity:.5}
.ebmx-row input{-webkit-appearance:none;appearance:none;box-sizing:border-box;width:100%;min-width:0;height:44px;margin:0;border-radius:10px;background:none;cursor:pointer;touch-action:none}
.ebmx-row input::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(90deg,var(--c,#e2b84a) var(--v),rgba(243,230,200,.22) var(--v))}
.ebmx-row input::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-9px;border:0;border-radius:50%;background:#f3e6c8;box-shadow:0 1px 4px rgba(0,0,0,.6)}
.ebmx-row input::-moz-range-track{height:6px;border-radius:3px;background:linear-gradient(90deg,var(--c,#e2b84a) var(--v),rgba(243,230,200,.22) var(--v))}
.ebmx-row input::-moz-range-thumb{width:24px;height:24px;border:0;border-radius:50%;background:#f3e6c8}
/* what the open drawer would lie on (drawer.ts) */
[data-ebmx-under],[data-ebmx-under] *{visibility:hidden!important}
@media (prefers-reduced-motion:no-preference){.ebmx-drawer{animation:ebmx-in .16s ease-out}}
@keyframes ebmx-in{from{opacity:0;transform:translateX(24px)}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebmx-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
