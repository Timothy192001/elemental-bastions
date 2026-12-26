// `ebwp-`: the scouts' report. Everything else on the city's page is hidden while it is up, so it has the page to itself.
const CSS = `
.ebct-root.ebwp-on>:not(canvas):not(.ebwp),.ebct-root.ebwp-on>:not(canvas):not(.ebwp) *{visibility:hidden!important}
.ebwp{position:absolute;inset:0;z-index:9;display:grid;place-items:center;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  background:rgba(8,7,6,.42);color:#f3e6c8;font:500 13px/1.25 system-ui,-apple-system,sans-serif;touch-action:pan-y;user-select:none;-webkit-user-select:none;
  --blade:#f3e6c8;--torch:#ffab4a;--ram:#ff7d6b;--ladder:#8fd0ff}
.ebwp[hidden]{display:none}
.ebwp *{box-sizing:border-box}
.ebwp-card{display:grid;width:min(780px,100%);grid-template:"head head head" auto "plan list list" auto "tip tip go" auto/minmax(150px,232px) minmax(0,1fr) auto;gap:8px 16px;align-items:center;padding:10px 14px 12px;border-radius:14px;
  border:1px solid #efcc8a75;border-top:3px solid var(--foe);background:linear-gradient(150deg,#292318f5,#141311f5);animation:ebwp-in .25s ease-out}
.ebwp header{grid-area:head;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px}
.ebwp h2{margin:0;font:600 21px/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.ebwp p{margin:0;color:#d8c9a6}
.ebwp p b{color:#fff3d6}
.ebwp header b{color:var(--foe)}
.ebwp-plan{grid-area:plan;display:block;width:100%;max-height:232px;border-radius:10px;background:#1c2019}
.ebwp svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ebwp-plan text{fill:#d8c9a6;stroke:none;font:600 10px system-ui;text-anchor:middle}
.ebwp-plan .ebwp-road{fill:#3a3226;stroke:none}
.ebwp-plan .ebwp-stone{fill:#8a8172;stroke:none}
.ebwp-plan .ebwp-way{stroke-width:2;stroke-dasharray:5 5;opacity:.75}
.ebwp-plan .ebwp-heavy{stroke-width:3.5}
.ebwp-plan .ebwp-line{stroke-width:2.5}
.ebwp-plan .ebwp-lob{stroke-width:1.5;stroke-dasharray:1 5}
.ebwp-plan .ebwp-tip{fill:currentColor;stroke:none}
.ebwp-plan g[transform]{stroke-width:2.4;paint-order:stroke;filter:drop-shadow(0 0 2px #000) drop-shadow(0 0 2px #000)}
.ebwp-blade{color:var(--blade)}
.ebwp-torch{color:var(--torch)}
.ebwp-ram,.ebwp-champion,.ebwp-trebuchet{color:var(--ram)}
.ebwp-ladder,.ebwp-rope{color:var(--ladder)}
.ebwp table{grid-area:list;width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.ebwp thead th{padding:2px 0;font-size:11px;color:#d8c9a6}
.ebwp :is(td,thead th:not(:first-child)){width:32px;text-align:center}
.ebwp td{color:#f3e6c8;font-weight:600;font-size:14px}
.ebwp td i{font-style:normal;opacity:.4}
.ebwp thead th:first-child{padding-right:8px;text-align:right}
.ebwp tbody th{display:flex;align-items:center;gap:8px;padding:3px 0;text-align:left;font-weight:500}
.ebwp tbody th svg{flex:none;width:22px;height:22px}
.ebwp tbody th b{display:block;color:#f3e6c8;font-weight:600;line-height:1.15}
.ebwp tbody th small{display:block;color:#c9bb9b;font-size:11px;line-height:1.15}
.ebwp tbody tr{border-top:1px solid rgba(243,230,200,.12)}
.ebwp tbody+tbody tr:first-child{border-top-color:rgba(243,230,200,.5)}
.ebwp tbody .ebwp-group th{padding:3px 0 1px;color:#d8c9a6;font-size:11px;font-weight:600}
.ebwp .ebwp-group+tr{border-top:0}
.ebwp .ebwp-now{background:rgba(241,206,136,.16);color:#ffe4af}
.ebwp p.ebwp-tip{grid-area:tip;padding:7px 10px;border-left:3px solid #f1ce88;border-radius:0 8px 8px 0;background:rgba(241,206,136,.1)}
.ebwp kbd{font:700 10px/1 system-ui;padding:2px 5px;border-radius:4px;background:rgba(255,255,255,.16)}
.ebwp-go{grid-area:go;justify-self:end;min-width:170px;min-height:48px;padding:5px 18px;border:1px solid #ffe2a9;border-radius:10px;background:#f1ce88;color:#21180c;font:600 15px/1.15 system-ui;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.ebwp-go small{display:block;font-size:11px;font-weight:500}
.ebwp-go:focus-visible{outline:2px solid #fff;outline-offset:2px}
@media (pointer:coarse){.ebwp kbd{display:none}}
@media (max-height:480px){.ebwp-card{padding:7px 12px 8px;gap:5px 14px}.ebwp h2{font-size:18px}.ebwp tbody th{padding:2px 0}.ebwp-plan{max-height:200px}.ebwp{font-size:12px}}
@media (max-width:600px) and (orientation:portrait){.ebwp-card{grid-template:"head" auto "plan" auto "list" auto "tip" auto "go" auto/minmax(0,1fr);gap:12px}.ebwp-plan{height:200px}.ebwp-go{justify-self:stretch}.ebwp :is(td,thead th:not(:first-child)){width:29px}}
/* a short phone: the plan shows the ways, the words for them go */
@media (max-width:600px) and (max-height:820px) and (orientation:portrait){.ebwp-card{gap:8px}.ebwp-plan{height:150px}.ebwp tbody th small{display:none}}
@keyframes ebwp-in{from{opacity:0;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){.ebwp-card{animation:none}}
`

export function addStyles(): void {
  if (document.getElementById('ebwp-css')) return
  const style = document.createElement('style')
  style.id = 'ebwp-css'
  style.textContent = CSS
  document.head.append(style)
}
