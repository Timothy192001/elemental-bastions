// The Dojo Trials' own CSS, prefix `ebdt-`: the prompt in the city, the panels and the trial's few pieces of page.
const T = 'env(safe-area-inset-top,0px)'
const R = 'env(safe-area-inset-right,0px)'
const B = 'env(safe-area-inset-bottom,0px)'
const L = 'env(safe-area-inset-left,0px)'
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const SANS = '"Avenir Next","Segoe UI",sans-serif'

const CSS = `
.ebdt-near{position:absolute;z-index:2;left:50%;bottom:calc(80px + ${B});transform:translateX(-50%);min-height:44px;padding:4px 14px;border:1px solid rgba(255,226,160,.6);border-radius:22px;background:rgba(20,17,14,.78);
  color:#f3e6c8;font:600 14px/1.15 ${SANS};white-space:nowrap;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebdt-near[hidden],.ebdt-root [hidden]{display:none!important}
.ebdt-near:hover{border-color:#f3e6c8}
.ebdt-near kbd{margin-right:7px;padding:1px 6px;border:1px solid rgba(255,226,160,.5);border-radius:5px;font:inherit;font-size:12px}
/* above the stations' prompt where that shows */
.ebct-root:has(.ebcs-near:not([hidden])) .ebdt-near{bottom:calc(132px + ${B})}
.ebct-root:has(.ebdt-near:not([hidden])) .ebct-hint{display:none}
.ebct-building .ebdt-near,.ebct-defend .ebdt-near{display:none!important}
@media (pointer:coarse){.ebdt-near kbd{display:none}}
@media (max-width:560px) and (orientation:portrait){
  .ebdt-near{bottom:calc(104px + ${B})}
  .ebct-root:has(.ebcs-near:not([hidden])) .ebdt-near{bottom:calc(156px + ${B})}
}
.ebdt-root{position:fixed;inset:0;z-index:39;overflow:hidden;background:#2a241d;color:#f3e6c8;font:400 14px/1.35 ${SANS};touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebdt-root *{box-sizing:border-box}
.ebdt-root canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ebdt-root button{color:inherit;font-family:inherit;cursor:pointer;touch-action:manipulation}
.ebdt-root button:focus-visible{outline:3px solid #fff3d6;outline-offset:2px}
.ebdt-btn{min-width:44px;min-height:44px;padding:6px 16px;border:1px solid rgba(243,230,200,.45);border-radius:10px;background:rgba(20,17,14,.8);font-size:15px;font-weight:600}
.ebdt-btn.main{border-color:var(--c);background:var(--c);color:#17130f!important}
.ebdt-btn:disabled{opacity:.5;cursor:default}
.ebdt-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(720px,calc(100% - 20px - ${L} - ${R}));max-height:calc(100% - 16px - ${T} - ${B});overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:14px 18px;border:1px solid rgba(243,230,200,.22);border-radius:16px;background:rgba(20,17,14,.92)}
.ebdt-panel header,.ebdt-row{display:flex;align-items:center;gap:10px}
.ebdt-panel header h2,.ebdt-row .grow{flex:1}
.ebdt-panel h2{margin:0;font:600 23px/1.1 ${SERIF}}
.ebdt-panel p{margin:4px 0 0;color:#d3c7ac}
.ebdt-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}
.ebdt-card{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:11px 12px;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(243,230,200,.07);text-align:left;font-size:13px;line-height:1.3}
.ebdt-card:not(:disabled):hover{border-color:var(--c)}
.ebdt-card:disabled{opacity:.6;cursor:default}
.ebdt-card b{font:600 17px/1.15 ${SERIF}}
.ebdt-card span{color:#d3c7ac}
.ebdt-card em{margin-top:auto;padding-top:4px;font-style:normal;font-weight:600;color:#ffe2a0}
.ebdt-medals{display:flex;gap:5px}
.ebdt-medals i{display:grid;place-items:center;width:26px;height:26px;border:2px solid rgba(243,230,200,.35);border-radius:50%;font:700 12px/1 ${SANS};color:rgba(243,230,200,.6)}
.ebdt-medals i.bronze.won{border-color:#e0a070;background:#a5642f;color:#fff}
.ebdt-medals i.silver.won{border-color:#eef1f4;background:#a9b1ba;color:#17130f}
.ebdt-medals i.gold.won{border-color:#ffeeb0;background:#dfa92c;color:#17130f}
.ebdt-end{display:flex;align-items:center;gap:18px;margin-top:10px}
.ebdt-big{flex:none;display:grid;place-items:center;width:92px;height:92px;border:4px solid rgba(243,230,200,.4);border-radius:50%;font:600 19px/1.1 ${SERIF};text-align:center}
.ebdt-big.bronze{border-color:#e0a070;background:#8d5427;color:#fff}
.ebdt-big.silver{border-color:#eef1f4;background:#a9b1ba;color:#17130f}
.ebdt-big.gold{border-color:#ffeeb0;background:#dfa92c;color:#17130f}
.ebdt-end dl{flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:6px 12px;margin:0}
.ebdt-end dt{font-size:12px;color:#c2b597}
.ebdt-end dd{margin:0;font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}
.ebdt-panel .ebdt-gain{min-height:20px;margin-top:10px;font-size:15px;font-weight:600;color:#ffe2a0}
.ebdt-row{margin-top:12px}
.ebdt-top{position:absolute;inset:0 0 auto;display:grid;grid-template-columns:auto minmax(0,560px) auto;justify-content:space-between;align-items:center;gap:6px 14px;padding:calc(8px + ${T}) calc(12px + ${R}) 8px calc(12px + ${L})}
.ebdt-track{position:relative;height:46px;overflow:hidden;border:1px solid rgba(243,230,200,.25);border-radius:23px;background:rgba(14,12,10,.76)}
.ebdt-hit{position:absolute;left:14%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;border:3px solid #fff3d6;border-radius:50%}
.ebdt-note{position:absolute;left:0;top:50%;width:30px;height:30px;margin:-15px 0 0 -15px;display:grid;place-items:center;border-radius:50%;background:var(--c);color:#17130f;font-size:15px;font-weight:700;will-change:transform}
.ebdt-note.strike{border-radius:8px}
.ebdt-note.block{border-radius:4px 4px 15px 15px}
.ebdt-score{min-width:74px;text-align:right;text-shadow:0 1px 4px #000}
.ebdt-score b{display:block;font:600 23px/1.05 ${SERIF};font-variant-numeric:tabular-nums}
.ebdt-word{position:absolute;left:50%;top:calc(66px + ${T});transform:translateX(-50%);font:600 clamp(24px,7vh,40px)/1 ${SERIF};white-space:nowrap;text-shadow:0 2px 8px #000,0 0 2px #000;pointer-events:none}
.ebdt-word.perfect{color:#ffe28a}.ebdt-word.miss{color:#ffb3a3}
.ebdt-word.pop{animation:ebdt-pop .7s ease-out both}
@keyframes ebdt-pop{0%{opacity:0;transform:translateX(-50%) scale(.75)}14%{opacity:1;transform:translateX(-50%) scale(1.06)}26%{transform:translateX(-50%) scale(1)}70%{opacity:1}100%{opacity:0}}
.ebdt-still .ebdt-word.pop{animation-name:ebdt-fade}
@keyframes ebdt-fade{0%,75%{opacity:1}100%{opacity:0}}
.ebdt-keys{position:absolute;right:calc(18px + ${R});bottom:calc(18px + ${B});display:flex;align-items:flex-end;gap:14px}
.ebdt-key{display:grid;place-content:center;gap:2px;width:92px;height:92px;border:2px solid var(--c);border-radius:50%;background:rgba(14,12,10,.72);font-size:16px;font-weight:700;touch-action:none!important}
.ebdt-key:active{background:var(--c);color:#17130f}
.ebdt-key kbd{justify-self:center;padding:1px 7px;border-radius:6px;background:#f3e6c8;color:#17130f;font:700 12px/1.3 ${SANS}}
.ebdt-tip{position:absolute;left:calc(14px + ${L});bottom:calc(18px + ${B});max-width:min(330px,calc(100% - 262px - ${L} - ${R}));margin:0;padding:8px 13px;border-radius:12px;background:rgba(14,12,10,.72);pointer-events:none;transition:opacity .5s}
.ebdt-tip.gone{opacity:0}
@media (max-width:620px){
  .ebdt-top{grid-template-columns:auto auto}.ebdt-track{grid-column:1/-1;grid-row:2}
  .ebdt-word{top:calc(122px + ${T})}
  .ebdt-cards{grid-template-columns:1fr;gap:8px}
  .ebdt-end{gap:12px}.ebdt-big{width:76px;height:76px;font-size:16px}.ebdt-end dl{grid-template-columns:1fr 1fr}
  .ebdt-row{flex-wrap:wrap}.ebdt-row .grow{flex:0}
  .ebdt-tip{right:calc(14px + ${R});bottom:calc(124px + ${B});max-width:none}
}
@media (max-height:430px) and (min-width:621px){.ebdt-panel{padding:10px 16px}.ebdt-cards{margin-top:9px}.ebdt-card{padding:9px 11px}}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addDojoStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebdt-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}
