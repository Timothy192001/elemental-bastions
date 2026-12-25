// `ebtx-`: the siege traps' button and page. While the page is open the rest of the raid's page is hidden.
const CSS = `
.ebtx-open[hidden]{display:none!important}
.ebct-root .ebct-top .ebtx-open{white-space:nowrap}
.ebct-root .ebct-top .ebtx-open:disabled{opacity:.55;cursor:default}
.ebct-root:not(.ebct-defend) .ebtx-open{display:none}
.ebtx-open b{font-variant-numeric:tabular-nums;color:#ffd76a}
.ebtx-open kbd{margin-left:6px;font:700 10px/1 system-ui;padding:3px 5px;border-radius:4px;background:rgba(255,255,255,.14)}
.ebct-root.ebtx-on>:not(canvas):not(.ebtx),.ebct-root.ebtx-on>:not(canvas):not(.ebtx) *{visibility:hidden!important}
.ebtx{position:absolute;inset:0;z-index:9;display:grid;place-items:center;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  background:rgba(8,7,6,.45);color:#f3e6c8;font:500 13px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif}
.ebtx[hidden]{display:none}
.ebtx *{box-sizing:border-box}
.ebtx-card{display:grid;width:min(820px,100%);grid-template:"head head" auto "say say" auto "road shop" minmax(0,1fr)/minmax(190px,236px) minmax(0,1fr);gap:6px 14px;padding:10px 14px 12px;border-radius:14px;border:1px solid #efcc8a75;border-top:3px solid var(--c);background:linear-gradient(150deg,#292318f7,#141311f7)}
.ebtx header{grid-area:head;display:flex;align-items:center;gap:6px 14px}
.ebtx h2{flex:1;min-width:0;margin:0;font:600 20px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebtx-coins{display:flex;align-items:center;gap:6px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.ebtx-coins::before{content:"";width:14px;height:14px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffe9a8,#d99a26 70%);box-shadow:inset 0 0 0 1.5px #a86f12}
.ebtx p{margin:0;color:#d8c9a6}
.ebtx .ebtx-say{grid-area:say;min-height:1.25em;color:#ffe4af}
.ebtx button{font:600 13px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;color:inherit;min-height:44px;margin:0;padding:4px 10px;border-radius:10px;border:1px solid rgba(243,230,200,.4);background:#302a22;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebtx button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.ebtx .ebtx-close{background:#f1ce88;border-color:#ffe2a9;color:#21180c;white-space:nowrap}
.ebtx svg{flex:none;width:22px;height:22px;fill:none;stroke:var(--t);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ebtx-road{grid-area:road;display:grid;grid-template:auto repeat(3,minmax(50px,1fr)) auto/1fr 1fr;gap:6px 24px;padding:6px 10px;border-radius:10px;background:linear-gradient(90deg,#1c2019,#3a3226 12% 88%,#1c2019)}
.ebtx-road i{grid-column:1/-1;font-style:normal;font-size:11px;text-align:center;color:#ff9c8a}
.ebtx-road .ebtx-gate{padding:3px;border-radius:4px;background:#8a8172;color:#14110e;font-weight:700}
.ebtx-road button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;padding:3px 2px;font-size:11px;--t:#cfc5ac;border:1.5px dashed rgba(243,230,200,.45);background:rgba(20,17,14,.6)}
.ebtx-road button[style]{border-style:solid;border-color:var(--t)}
.ebtx-road button[aria-pressed=true]{background:#5b4520;border-color:#ffe2a9;box-shadow:0 0 0 1px #ffe2a9}
.ebtx-road b{font-size:19px;line-height:22px}
.ebtx-shop{grid-area:shop;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;gap:8px;min-width:0}
.ebtx-shop section{display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px;border:1px solid color-mix(in srgb,var(--t) 45%,transparent);border-radius:10px;background:color-mix(in srgb,var(--t) 7%,#1b1713)}
.ebtx-shop .ebtx-one{grid-column:1/-1}
.ebtx h3{display:flex;align-items:center;gap:7px;margin:0;font:600 14px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif}
.ebtx-shop button{margin-top:auto;border-color:color-mix(in srgb,var(--t) 70%,transparent);font-variant-numeric:tabular-nums}
.ebtx-shop button[aria-disabled=true]{border-color:rgba(243,230,200,.2);background:transparent;color:#cbbf9f}
@media (pointer:coarse){.ebtx-open kbd{display:none}}
@media (max-height:480px){.ebtx-card{padding:7px 12px 8px;gap:4px 12px}.ebtx h2{font-size:18px}.ebtx-shop section{padding:6px 9px}.ebtx{font-size:12px}.ebtx-road{gap:5px 20px;padding:4px 8px}}
@media (max-width:675px) and (orientation:landscape){.ebtx h3{font-size:13px}.ebtx h2{font-size:16px}.ebtx-card{grid-template-columns:minmax(150px,180px) minmax(0,1fr)}}
@media (max-width:600px) and (orientation:portrait){
  .ebtx-card{grid-template:"head" auto "say" auto "road" auto "shop" auto/minmax(0,1fr);gap:8px;padding:10px 12px 12px}
  .ebtx header{flex-wrap:wrap}.ebtx h2{flex-basis:100%}.ebtx-coins{flex:1}
  .ebtx-road{grid-template-rows:auto repeat(3,56px) auto}
  .ebtx h3{font-size:13px}
}
@media (max-width:675px){.ebct-root .ebct-top .ebtx-open{white-space:normal;padding:4px 5px;flex:0 0 50px;font-size:13px}.ebct-root.ebct-defend .ebct-top:has(.ebtx-open:not([hidden]))>button{padding-inline:4px}}
`

let users = 0

/** Puts the styles on the page; what comes back takes them off with the last that needs them. */
export function addStyles(): () => void {
  if (users++ === 0) {
    const s = document.createElement('style')
    s.id = 'ebtx-css'
    s.textContent = CSS
    document.head.append(s)
  }
  let on = true
  return () => {
    if (on && --users === 0) document.getElementById('ebtx-css')?.remove()
    on = false
  }
}
