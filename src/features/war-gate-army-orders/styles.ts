// `ebga-`: the War Gate's popup and the two army orders. The orders lie in the free cells beside siege-commander-orders'
// button (the same rows and columns as its drawer), and give way while that drawer is open.
export const GATE_CSS = `
.ebga-gate{position:absolute;inset:0;z-index:30;display:grid;place-items:center;overflow:auto;box-sizing:border-box;color:#f7f1e3;font:500 14px/1.35 system-ui,-apple-system,sans-serif;
  padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(8,9,12,.58);user-select:none;-webkit-user-select:none}
.ebga-gate *{box-sizing:border-box}
.ebga-card{width:min(560px,100%);padding:16px;border-radius:18px;background:rgba(17,18,23,.96);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);box-shadow:0 18px 60px rgba(0,0,0,.55);animation:ebga-in .2s ease-out}
.ebga-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}
.ebga-head h2{margin:0;font:600 22px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebga-gate button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;min-height:44px;border-radius:12px}
.ebga-gate button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebga-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.ebga-gate .ebga-way{display:grid;grid-template-columns:44px 1fr;column-gap:12px;align-items:center;text-align:left;padding:14px;min-height:112px;border:1px solid color-mix(in srgb,var(--w) 65%,transparent);background:linear-gradient(150deg,color-mix(in srgb,var(--w) 34%,#15161b),#15161b 78%)}
.ebga-way svg{width:44px;height:44px;color:var(--w)}
.ebga-way b{display:block;font-size:20px;line-height:1.15}
.ebga-way small{display:block;font-size:13px;line-height:1.3;color:#d9d2c0}
.ebga-way em{display:block;margin-top:4px;font-style:normal;font-size:13px;font-weight:600;color:var(--w)}
.ebga-gate .ebga-way[data-go=train]{border-style:dashed;background:#15161b}
@media (hover:hover){.ebga-way:hover{border-color:#fff}}
.ebga-gate .ebga-x{min-width:44px;padding:0 14px;border:1px solid rgba(255,255,255,.22);background:transparent}
.ebga-gate .ebga-all{display:block;margin:8px auto -6px;padding:0 14px;border:0;background:transparent;color:#d9d2c0;text-decoration:underline;text-underline-offset:3px}
@media (max-width:480px){.ebga-pair{grid-template-columns:1fr}.ebga-gate .ebga-way{min-height:96px}}
@keyframes ebga-in{from{opacity:0;transform:translateY(10px)}}
@media (prefers-reduced-motion:reduce){.ebga-card{animation:none}}
`

export const ORDERS_CSS = `
.ebga{position:absolute;inset:0;z-index:7;pointer-events:none;color:#f7f1e3;font:600 11px/1.1 system-ui,-apple-system,sans-serif;user-select:none;-webkit-user-select:none;
  --l:max(12px,env(safe-area-inset-left));--r:max(12px,env(safe-area-inset-right));--b:max(12px,env(safe-area-inset-bottom));
  --gap:6px;--h:53px;--room:calc(50vw - 137px - var(--l));--w:min(124px,calc((var(--room) - 2*var(--gap))/3))}
.ebga[hidden],.ebga [hidden]{display:none!important}
.ebga *{box-sizing:border-box}
.ebga-pick{position:absolute;left:calc(var(--l) + var(--w) + var(--gap));bottom:var(--b);width:calc(2*var(--w) + var(--gap));height:var(--h);display:flex;border-radius:12px;overflow:hidden;background:rgba(15,17,21,.9);border:1px solid color-mix(in srgb,var(--c) 60%,transparent);pointer-events:auto}
.ebga button{position:relative;margin:0;border:0;color:inherit;font:inherit;cursor:pointer;pointer-events:auto;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebga button:focus-visible{outline:2px solid #fff;outline-offset:-3px}
.ebga-pick button{flex:1 1 0;min-width:0;padding:3px 2px;background:transparent;display:grid;justify-items:center;align-content:center;gap:2px;white-space:nowrap}
.ebga-pick button+button{border-left:1px solid color-mix(in srgb,var(--c) 35%,transparent)}
.ebga-pick svg{width:18px;height:18px;color:var(--c)}
.ebga-pick button[aria-pressed=true]{background:var(--d);box-shadow:inset 0 -3px var(--c)}
.ebga-pick button:active{background:var(--d)}
.ebga-now{font-size:10px;font-weight:600;font-variant-numeric:tabular-nums;color:#fff;letter-spacing:-.01em}
.ebga-name{letter-spacing:-.02em}
.ebga-pick button[aria-pressed=true] svg{display:none}
.ebga .ebga-own{position:absolute;left:calc(var(--l) + var(--w) + var(--gap));bottom:calc(var(--b) + var(--h) + var(--gap));width:calc(2*var(--w) + var(--gap));height:44px;border-radius:12px;border:1px solid var(--c);background:rgba(15,17,21,.9);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px}
.ebga-own svg{width:18px;height:18px;color:var(--c)}
.ebga kbd{font:700 9px/1 system-ui;padding:2px 4px;border-radius:3px;background:rgba(255,255,255,.14)}
.ebga-pick kbd{position:absolute;right:4px;top:4px}
.ebga-pick.ebga-beat{animation:ebga-beat .75s ease-out 2}
@keyframes ebga-beat{0%{box-shadow:0 0 0 0 var(--c)}100%{box-shadow:0 0 0 16px transparent}}
@media (pointer:coarse){.ebga kbd{display:none}}
/* its rows and columns are the drawer's: whatever moves that one is repeated here */
@media (max-width:760px) and (orientation:landscape){.ebga{--h:48px;--room:min(288px,calc(100vw - var(--l) - var(--r) - 290px))}.ebct-root:has(.ebwd-gun:not([hidden])) .ebga{--room:calc(50vw - 137px - var(--l))}}
@media (max-width:675px) and (orientation:portrait){.ebga{--h:56px;--room:calc(100vw - var(--l) - var(--r) - 78px)}.ebga-pick{bottom:calc(var(--b) + 240px)}.ebga .ebga-own{left:var(--l);width:calc(2*var(--w) - 22px);bottom:calc(var(--b) + 302px)}}
.ebct-root:has(.ebtc-open[aria-expanded=true]) .ebga{display:none}
.ebct-root:has(.ebwd-gun:not([hidden])) .ebga-own{display:none}
@media (prefers-reduced-motion:reduce){.ebga-pick.ebga-beat{animation:none;border-color:#fff}}
`
