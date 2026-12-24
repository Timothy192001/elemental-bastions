// The drills' own CSS (prefix ebdr-), put into the page once.
import { FAMILY_CSS } from '../../../game/bend-icons.ts'

const SAFE = { t: 'env(safe-area-inset-top,0px)', r: 'env(safe-area-inset-right,0px)', b: 'env(safe-area-inset-bottom,0px)', l: 'env(safe-area-inset-left,0px)' }
const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'

const CSS = `
.ebdr-root{position:absolute;inset:0;z-index:3;overflow:hidden;color:#f3e6c8;font:400 14px/1.35 "Avenir Next","Segoe UI",sans-serif;touch-action:none;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.ebdr-root [hidden]{display:none!important}
.ebdr-root button{color:inherit;font-family:inherit;cursor:pointer;touch-action:manipulation}
.ebdr-root button:focus-visible{outline:3px solid #fff3d6;outline-offset:2px}
.ebdr-btn{min-height:44px;min-width:44px;padding:6px 16px;border:1px solid rgba(243,230,200,.45);border-radius:10px;background:rgba(20,17,14,.8);font-size:15px;font-weight:600}
.ebdr-btn.main{background:var(--el);border-color:var(--el);color:#17130f}
.ebdr-btn[aria-pressed=true]{background:rgba(243,230,200,.92);color:#17130f}
/* the panels: what to practise, and how it went */
.ebdr-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);box-sizing:border-box;width:min(660px,calc(100% - 20px - ${SAFE.l} - ${SAFE.r}));
  max-height:calc(100% - 16px - ${SAFE.t} - ${SAFE.b});overflow:auto;touch-action:pan-y;padding:16px 20px;border-radius:16px;background:rgba(20,17,14,.93);border:1px solid rgba(243,230,200,.22)}
.ebdr-panel h2{margin:0;font:600 25px/1.1 ${SERIF}}
.ebdr-panel p{margin:4px 0 0;color:#d3c7ac}
.ebdr-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}
.ebdr-row .grow{flex:1}
.ebdr-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}
.ebdr-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-height:112px;padding:11px 13px;border:1px solid rgba(243,230,200,.35);border-radius:12px;background:rgba(243,230,200,.07);text-align:left;font-size:13px;line-height:1.3}
.ebdr-card:hover{border-color:var(--el)}
.ebdr-card b{font:600 18px/1.15 ${SERIF}}
.ebdr-card span{color:#d3c7ac}
.ebdr-card i{margin-top:auto;padding-top:5px;font-style:normal;font-weight:600;color:var(--el)}
.ebdr-end{display:flex;gap:18px;align-items:center;margin-top:10px}
.ebdr-grade{flex:none;display:grid;place-items:center;width:92px;height:92px;border-radius:50%;border:3px solid var(--el);font:600 54px/1 ${SERIF};color:var(--el)}
.ebdr-end dl{flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:6px 14px;margin:0}
.ebdr-end dt{font-size:12px;color:#c2b597}
.ebdr-end dd{margin:0;font-size:18px;font-weight:600;font-variant-numeric:tabular-nums}
.ebdr-panel .ebdr-gain{margin-top:12px;font-size:15px;font-weight:600;color:#ffe2a0}
/* the drill itself */
.ebdr-run{position:absolute;inset:0}
.ebdr-top{position:absolute;top:0;left:0;right:0;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px 14px;align-items:start;padding:calc(8px + ${SAFE.t}) calc(12px + ${SAFE.r}) 14px calc(12px + ${SAFE.l});background:linear-gradient(rgba(10,8,6,.62),transparent);pointer-events:none}
.ebdr-top button{pointer-events:auto}
.ebdr-mid{justify-self:center;width:100%;max-width:620px}
.ebdr-track{position:relative;height:46px;overflow:hidden;border-radius:23px;background:rgba(14,12,10,.74);border:1px solid rgba(243,230,200,.25)}
.ebdr-hit{position:absolute;left:18%;top:50%;width:40px;height:40px;margin:-22px 0 0 -22px;border:2px solid #fff3d6;border-radius:50%}
.ebdr-hit.good{border-color:var(--el);box-shadow:0 0 14px var(--el)}
.ebdr-hit.bad{border-color:#ff8f7a}
.ebdr-note{position:absolute;left:0;top:50%;display:grid;place-items:center;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:var(--c,var(--el));color:#17130f;font-size:17px;font-weight:700;will-change:transform}
.ebdr-note svg{width:23px;height:23px;fill:currentColor}
.ebdr-note svg .l,.ebdr-key svg .l{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ebdr-note svg .k,.ebdr-key svg .k{fill:none;stroke:#17130f;stroke-width:1.4}
.ebdr-note svg .k{stroke:var(--c,var(--el))}
.ebdr-note.kick{border-radius:9px}
.ebdr-note.last{box-shadow:0 0 0 3px rgba(255,243,214,.85)}
.ebdr-ask{min-height:21px;margin:5px 0 0;text-align:center;font-size:15px;font-weight:600;text-shadow:0 1px 4px #000}
.ebdr-score{min-width:104px;text-align:right;text-shadow:0 1px 4px rgba(0,0,0,.8)}
.ebdr-score b{display:block;font:600 25px/1.05 ${SERIF};font-variant-numeric:tabular-nums}
.ebdr-score span{font-weight:600;color:#ffe2a0}
.ebdr-bar{height:6px;margin-top:4px;border-radius:3px;background:rgba(243,230,200,.24);overflow:hidden}
.ebdr-bar i{display:block;height:100%;background:var(--el);transform:scaleX(var(--fill,0));transform-origin:0 50%;transition:transform .12s}
.ebdr-word{position:absolute;left:50%;top:max(31%,122px);transform:translateX(-50%);text-align:center;white-space:nowrap;pointer-events:none;font:600 clamp(25px,6.5vh,42px)/1 ${SERIF};text-shadow:0 2px 8px #000,0 0 2px #000}
.ebdr-word small{display:block;margin-top:5px;font:600 13px/1 "Avenir Next","Segoe UI",sans-serif}
.ebdr-word.perfect{color:#ffe28a}.ebdr-word.miss{color:#ffb3a3}
.ebdr-word.pop{animation:ebdr-pop .75s ease-out both}
@keyframes ebdr-pop{0%{opacity:0;transform:translateX(-50%) scale(.7)}14%{opacity:1;transform:translateX(-50%) scale(1.08)}26%{transform:translateX(-50%) scale(1)}70%{opacity:1}100%{opacity:0}}
.ebdr-hint{position:absolute;left:50%;bottom:calc(18px + ${SAFE.b});transform:translateX(-50%);margin:0;padding:7px 15px;border-radius:14px;background:rgba(14,12,10,.7);text-align:center;pointer-events:none;width:max-content;max-width:calc(100% - 48px)}
.ebdr-keys{position:absolute;left:50%;bottom:calc(16px + ${SAFE.b});transform:translateX(-50%);display:flex;gap:8px}
.ebdr-key{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;box-sizing:border-box;padding:3px;border:2px solid var(--c);border-radius:13px;background:rgba(14,12,10,.8);color:var(--c)!important;font-size:12px;line-height:1.05;font-weight:600}
.ebdr-key svg{width:27px;height:27px;fill:currentColor;pointer-events:none}
.ebdr-key span{color:#f3e6c8}
.ebdr-key kbd{position:absolute;top:-9px;left:50%;transform:translateX(-50%);padding:1px 7px;border-radius:6px;background:#f3e6c8;color:#17130f;font:700 12px/1.3 inherit;font-family:inherit;white-space:nowrap}
.ebdr-keys .ebdr-key{width:92px;height:66px}
.ebdr-key.now{background:var(--c);color:#17130f!important}
.ebdr-key.now span{color:#17130f}
.ebdr-key:active{filter:brightness(1.3)}
.ebdr-pad{position:absolute;right:${SAFE.r};bottom:${SAFE.b};width:0;height:0;transform:scale(var(--pad,1));transform-origin:100% 100%}
.ebdr-pad .ebdr-key{position:absolute;touch-action:none;font-size:11px}
.ebdr-pad .round{border-radius:50%;font-size:15px}
.ebdr-stick{position:absolute;left:var(--sx);top:var(--sy);width:104px;height:104px;margin:-52px 0 0 -52px;border:2px solid rgba(243,230,200,.5);border-radius:50%;pointer-events:none}
.ebdr-stick i{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(243,230,200,.6)}
@media (max-width:620px){
  .ebdr-top{grid-template-columns:auto 1fr}.ebdr-mid{grid-column:1/-1;grid-row:2}
  .ebdr-cards{grid-template-columns:1fr}.ebdr-card{min-height:0}
  .ebdr-word{top:max(27%,172px)}.ebdr-panel{padding:14px}
  .ebdr-end{gap:12px}.ebdr-grade{width:70px;height:70px;font-size:40px}
  .ebdr-keys{gap:4px}.ebdr-keys .ebdr-key{width:58px}.ebdr-keys .ebdr-key span{font-size:10px}
}
@media (max-height:430px) and (min-width:621px){.ebdr-panel{padding:11px 18px}.ebdr-row,.ebdr-cards{margin-top:9px}.ebdr-card{min-height:104px}}
@media (prefers-reduced-motion:reduce){.ebdr-bar i{transition:none}}
.ebdr-still .ebdr-word.pop{animation-name:ebdr-still}
@keyframes ebdr-still{0%,75%{opacity:1}100%{opacity:0}}
${FAMILY_CSS.replaceAll('.ebe-', '.ebdr-key.ebe-')}
${FAMILY_CSS.replaceAll('.ebe-', '.ebdr-note.ebe-')}
`

export function addDrillStyles(doc: Document = document): void {
  if (doc.getElementById('ebdr-css')) return
  const s = doc.createElement('style')
  s.id = 'ebdr-css'
  s.textContent = CSS
  doc.head.append(s)
}
