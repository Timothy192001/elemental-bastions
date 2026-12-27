// The CSS of the "Graphics & audio" page (prefix `ebgv-`): it lies where the Menu drawer lies and looks like it.
export const CSS = `
/* only the Menu drawer shows it, as a tile of its own (city-hud-clean): never a button on the HUD, in a raid neither */
.ebct-root .ebgv-open{display:none!important}
.ebgv-root{position:absolute;inset:0;z-index:60;display:flex;justify-content:flex-end;background:rgba(10,8,6,.52)}
.ebgv-root *{box-sizing:border-box}
.ebgv-panel{display:flex;flex-direction:column;width:min(368px,94vw);max-height:100%;color:#f3e6c8;font:600 14px/1.25 system-ui,-apple-system,sans-serif;
  padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) 14px;
  background:linear-gradient(180deg,#181410f7,#0f0d0af9);border-left:1px solid rgba(241,206,136,.32);box-shadow:-8px 0 28px rgba(0,0,0,.55)}
.ebgv-panel header{flex:none;display:flex;align-items:center;gap:10px;padding-bottom:8px;border-bottom:1px solid rgba(243,230,200,.14)}
.ebgv-panel h3{flex:1;min-width:0;margin:0;font:600 17px/1.2 "Iowan Old Style","Palatino Linotype",Georgia,serif;color:#f8e9cb}
.ebgv-panel h4{margin:0 0 6px;font:600 11px/1.1 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.09em;color:rgba(243,230,200,.62)}
.ebgv-panel button{min-width:44px;min-height:44px;margin:0;padding:4px 10px;border:1px solid rgba(243,230,200,.28);border-radius:10px;background:rgba(255,255,255,.06);color:#f3e6c8;
  font:600 14px/1.1 system-ui,-apple-system,sans-serif;cursor:pointer;touch-action:manipulation}
.ebgv-panel button[aria-pressed=true]{background:#f1ce88;border-color:#ffe2a9;color:#21180c}
.ebgv-panel :is(button,input):focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebgv-body{flex:0 1 auto;min-height:0;overflow:hidden auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;gap:16px;padding:12px 2px 4px}
.ebgv-part{min-width:0}
.ebgv-pick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.ebgv-pick button{padding:4px 2px}
.ebgv-switch{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;margin-top:6px;cursor:pointer}
.ebgv-switch small{display:block;margin-top:2px;font-weight:400;font-size:12px;color:#b9ad94}
.ebgv-switch input{-webkit-appearance:none;appearance:none;flex:none;position:relative;width:52px;height:44px;margin:0;background:none;cursor:pointer}
.ebgv-switch input::before{content:"";position:absolute;inset:8px 0;border:1px solid rgba(243,230,200,.4);border-radius:14px;background:rgba(255,244,220,.06)}
.ebgv-switch input::after{content:"";position:absolute;top:13px;left:5px;width:18px;height:18px;border-radius:50%;background:#cdbf9f}
.ebgv-switch input:checked::before{border-color:#f1ce88;background:rgba(241,206,136,.45)}
.ebgv-switch input:checked::after{left:29px;background:#fff4dc}
.ebgv-slide{display:grid;grid-template-columns:58px 1fr 42px;align-items:center;gap:10px;min-height:44px}
.ebgv-slide output{text-align:right;font-variant-numeric:tabular-nums;color:#ffe3a6}
.ebgv-slide input{-webkit-appearance:none;appearance:none;width:100%;min-width:0;height:44px;margin:0;background:none;cursor:pointer;touch-action:none}
.ebgv-slide input::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(90deg,#e2b84a var(--v),rgba(243,230,200,.22) var(--v))}
.ebgv-slide input::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-9px;border:0;border-radius:50%;background:#f3e6c8}
.ebgv-slide input::-moz-range-track{height:6px;border-radius:3px;background:linear-gradient(90deg,#e2b84a var(--v),rgba(243,230,200,.22) var(--v))}
.ebgv-slide input::-moz-range-thumb{width:24px;height:24px;border:0;border-radius:50%;background:#f3e6c8}
.ebgv-note{flex:none;margin:8px 0 0;font-weight:400;font-size:12px;color:#d3c7ac}
/* a phone held sideways: both parts side by side, nothing to scroll */
@media (max-height:480px) and (orientation:landscape){.ebgv-panel{width:min(640px,84vw)}.ebgv-body{grid-template-columns:repeat(2,minmax(0,1fr))}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebgv-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
