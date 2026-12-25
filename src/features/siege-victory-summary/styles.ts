// `ebvs-`: the raid's end card with the score on it. The city's own rules for `.ebcw-end div` and `button` lie under these.
const CSS = `
.ebct-root.ebvs-on :is(.ebct-top,.ebwd,.ebtc,.ebut,.ebut-say,.ebsx-row,.ebsx-say,.ebcw-state,.ebcw-gate,.ebcw-note,.ebsb-root){visibility:hidden!important}
.ebct-root.ebvs-on :is(.ebct-top,.ebwd,.ebtc,.ebut,.ebsx-row,.ebcw-state,.ebcw-gate) *{visibility:hidden!important}
.ebcw:has(>.ebvs-end){z-index:9}
.ebvs-end{overflow:auto;overscroll-behavior:contain;touch-action:pan-y;box-sizing:border-box;background:rgba(8,7,6,.62);font:500 13px/1.25 system-ui,-apple-system,sans-serif;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  --gold:#f1ce88;--bad:#ff8a75;--cannons:#f1ce88;--garrison:#8fd0ff;--hero:#ff9d5c;--gate:#b9a2f0}
.ebvs-end *{box-sizing:border-box}
.ebvs-end>div{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;row-gap:10px;width:min(760px,100%);padding:14px 18px;text-align:left;border-top:3px solid var(--gold);animation:ebvs-in .3s ease-out}
.ebvs-lost>div{border-top-color:var(--bad)}
.ebvs-end h3{grid-column:1/-1;margin:0;font-size:26px}
.ebvs-held h3{color:#ffe4af}
.ebvs-lost h3{color:var(--bad)}
.ebvs-end p{margin:0}
.ebvs-end>div>p{grid-column:1/-1;margin-top:-6px}
.ebvs-end h4{display:flex;align-items:center;gap:5px;margin:0;color:#d8c9a6;font:600 12px/1.2 system-ui}
.ebvs-end svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ebvs-end small{color:#d8c9a6;font-size:11.5px;font-weight:500;line-height:1.25}
.ebvs-score{display:grid;gap:10px;min-width:0}
.ebvs-waves{width:100%;border-collapse:collapse;table-layout:fixed;font-variant-numeric:tabular-nums}
.ebvs-waves th:first-child{width:64px;text-align:left;color:#d8c9a6;font-weight:500}
.ebvs-waves :is(th,td){padding:3px 0;text-align:center;font-size:13px;font-weight:600}
.ebvs-waves tr+tr,.ebvs-waves tbody tr{border-top:1px solid rgba(243,230,200,.14)}
.ebvs-waves em{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.ebvs-waves thead span{margin-right:4px;font-size:11px}
.ebvs-won span{color:#9fdc9a}
.ebvs-end :is(.ebvs-broke,.ebvs-broke small){color:var(--bad)}
.ebvs-none{opacity:.45}
.ebvs-tiles{display:grid;grid-template-columns:1fr 1.2fr 1.3fr;gap:8px}
.ebvs-tiles article{display:flex;flex-direction:column;gap:3px;min-width:0;padding:8px 10px;border-radius:10px;background:rgba(243,230,200,.07)}
.ebvs-tiles strong{font:600 24px/1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:#fff3d6}
.ebvs-tiles .ebvs-mvp{background:rgba(241,206,136,.15)}
.ebvs-mvp h4,.ebvs-mvp strong{color:#ffe4af}
.ebvs-meter{display:grid;grid-template-columns:34px 1fr 34px;align-items:center;gap:6px;font-size:12px;font-variant-numeric:tabular-nums}
.ebvs-meter i{font-style:normal;color:#d8c9a6}
.ebvs-meter b{text-align:right}
.ebvs-meter u{display:block;height:7px;overflow:hidden;border-radius:4px;background:rgba(255,255,255,.14)}
.ebvs-meter s{display:block;height:100%;background:#9fdc9a;transform-origin:0 50%}
.ebvs-meter [data-low] s{background:var(--bad)}
.ebvs-by{display:grid;gap:5px}
.ebvs-by u{display:flex;gap:2px;height:8px;border-radius:4px;overflow:hidden;text-decoration:none}
.ebvs-by s{flex:1 1 0;min-width:3px;background:var(--k)}
.ebvs-by p{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:12px}
.ebvs-by span::before{content:"";display:inline-block;width:8px;height:8px;margin-right:5px;border-radius:2px;background:var(--k)}
.ebvs-by b{color:#f3e6c8}
.ebvs-cannons{--k:var(--cannons)}.ebvs-garrison{--k:var(--garrison)}.ebvs-hero{--k:var(--hero)}.ebvs-gate{--k:var(--gate)}
.ebvs-pay{width:206px;padding:9px 12px;border-radius:10px;background:rgba(0,0,0,.26)}
.ebvs-pay h4{color:#ffe4af;font-size:14px}
.ebvs-pay dl{display:grid;grid-template-columns:1fr auto;gap:4px 0;margin:6px 0;font-variant-numeric:tabular-nums}
.ebvs-pay dd{margin:0;padding-left:10px;text-align:right;font-weight:700;color:#ffe4af}
.ebvs-pay .ebvs-nil{color:#a99c80}
.ebvs-pay .ebvs-total{padding-top:6px;border-top:1px solid rgba(243,230,200,.3);font-size:16px;font-weight:700}
.ebvs-pay p{font-size:12px}
.ebvs-end footer{grid-column:1;display:flex;gap:8px;min-width:0}
.ebcw .ebvs-end button{margin:0;min-height:48px;font:600 15px/1.15 system-ui;background:#302a22;color:#f3e6c8}
.ebcw .ebvs-end footer button{flex:1 1 0;min-width:0}
.ebcw .ebvs-end footer .ebvs-first{background:var(--gold);color:#21180c;border-color:#ffe2a9}
.ebcw .ebvs-end button:focus-visible{outline:2px solid #fff;outline-offset:2px}
/* (whatever another feature puts under the buttons goes beside them) */
.ebcw .ebvs-end>div>button{grid-column:2;width:206px}
.ebvs-end:not(:has(>div>button)) footer{grid-column:1/-1}
@media (max-height:480px){.ebvs-end>div{padding:8px 14px 9px;row-gap:7px}.ebvs-end h3{grid-column:1;font-size:21px}.ebvs-end>div>p{margin-top:-4px}.ebvs-score{gap:7px}.ebvs-tiles article{padding:6px 9px;gap:2px}.ebvs-tiles strong{font-size:20px}.ebvs-waves :is(th,td){padding:1.5px 0}.ebvs-pay{padding:7px 11px}.ebvs-pay dl{gap:2px 0;margin:4px 0}.ebcw .ebvs-end button{min-height:44px}}
@media (max-width:600px){.ebvs-end>div{grid-template-columns:minmax(0,1fr);padding:14px 12px}.ebvs-pay{width:auto}.ebvs-tiles{grid-template-columns:1fr 1.15fr}.ebvs-wall{grid-column:1/-1}.ebcw .ebvs-end>div>button{grid-column:1;width:100%}}
@keyframes ebvs-in{from{opacity:0;transform:translateY(10px)}}
.ebvs-still>div{animation:none}
@media (prefers-reduced-motion:reduce){.ebvs-end>div{animation:none}}
`

/** On the page, and last there: each raid brings its own rules along again, and these lie over them. */
export function addStyles(): void {
  const style = document.getElementById('ebvs-css') ?? Object.assign(document.createElement('style'), { id: 'ebvs-css', textContent: CSS })
  document.head.append(style)
}
