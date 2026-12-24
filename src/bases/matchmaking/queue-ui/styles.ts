// The queue screen's own CSS (prefix ebqs-), put into the page once. Everything that moves is a transform or an opacity.
import { FLOW } from './flow.ts'

const SERIF = '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'
const SANS = '"Avenir Next","Segoe UI",sans-serif'
/** one ring running out over the country (s); a base lights up as it passes */
export const SWEEP = 3.6

const CSS = `
.ebqs-root{position:fixed;inset:0;z-index:40;overflow:hidden;outline:0;color:#f3e6c8;background:#14110e;font:400 16px/1.4 ${SANS};
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebqs-root *{box-sizing:border-box}
.ebqs-root[hidden],.ebqs-root [hidden]{display:none!important}
.ebqs-root h2,.ebqs-root p,.ebqs-root dl,.ebqs-root dd{margin:0}
.ebqs-page{position:absolute;inset:0;display:flex;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;
  padding:max(14px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left))}
.ebqs-search{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:clamp(20px,5vw,72px);width:100%;max-width:1040px;margin:auto}
.ebqs-map{width:min(80vh,40vw,460px);aspect-ratio:1;overflow:visible}
.ebqs-map .ebqs-mine{color:var(--me)}
.ebqs-map .ebqs-ring{fill:none;stroke:var(--me);stroke-width:1.5;vector-effect:non-scaling-stroke;opacity:0;transform-origin:100px 100px;animation:ebqs-ring ${SWEEP}s linear infinite}
.ebqs-map .ebqs-far{color:#f3e6c8;opacity:.2;animation:ebqs-far ${SWEEP}s linear infinite}
@keyframes ebqs-ring{0%{transform:scale(.12);opacity:0}8%{opacity:.9}100%{transform:scale(1);opacity:0}}
@keyframes ebqs-far{0%{opacity:.2}4%{opacity:.95}40%,100%{opacity:.2}}
.ebqs-root[data-phase=stopped] :is(.ebqs-ring,.ebqs-far){animation:none}
.ebqs-side{display:flex;flex-direction:column;gap:clamp(10px,3.4vh,26px);min-width:0}
.ebqs-link{display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;color:#d3c7ac}
.ebqs-link::before{content:"";width:10px;height:10px;border-radius:50%;border:2px solid currentColor}
.ebqs-root[data-link=online] .ebqs-link{color:#8fdc8a}
.ebqs-root[data-link=online] .ebqs-link::before{background:currentColor}
.ebqs-root[data-link=offline] .ebqs-link{color:#ff9c8a}
.ebqs-news{min-height:clamp(74px,19vh,104px)}
.ebqs-news h2{margin:0 0 4px;font:600 clamp(23px,3.6vw,38px)/1.15 ${SERIF};text-wrap:balance}
.ebqs-news p{color:#d3c7ac;text-wrap:pretty}
.ebqs-facts{display:flex;gap:clamp(24px,4vw,56px)}
.ebqs-facts dt{font-size:14px;color:#b9ad93}
.ebqs-facts dd{font:600 clamp(20px,2.6vw,30px)/1.2 ${SERIF};font-variant-numeric:lining-nums tabular-nums;white-space:nowrap}
.ebqs-acts{display:flex;flex-wrap:wrap;gap:10px}
.ebqs-root button{min-height:56px;padding:8px 20px;border:1px solid rgba(243,230,200,.35);border-radius:10px;background:transparent;color:inherit;font:600 16px/1.2 ${SANS};cursor:pointer;touch-action:manipulation}
.ebqs-root button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
.ebqs-root .ebqs-ai{flex:1 1 300px;min-width:0;border-color:transparent;background:var(--me);color:#14110e;text-align:left}
.ebqs-ai b,.ebqs-ai span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ebqs-ai b{font-size:17px}
.ebqs-ai span{margin-top:2px;font-weight:400;font-size:14px}
@media (hover:hover){.ebqs-root .ebqs-ai:hover{filter:brightness(1.1)}}

.ebqs-pair{position:absolute;inset:0;display:grid;grid-template-columns:1fr 1fr}
.ebqs-who{display:flex;flex-direction:column;justify-content:center;min-width:0;gap:4px;animation:ebqs-left .5s cubic-bezier(.16,1,.3,1) both;
  background:color-mix(in srgb,var(--c) 26%,#14110e)}
.ebqs-who:first-child{align-items:flex-end;text-align:right;padding:0 clamp(24px,5vw,80px) 0 max(18px,env(safe-area-inset-left))}
.ebqs-who:last-child{align-items:flex-start;padding:0 max(18px,env(safe-area-inset-right)) 0 clamp(24px,5vw,80px);animation-name:ebqs-right}
@keyframes ebqs-left{from{transform:translateX(-100%)}}
@keyframes ebqs-right{from{transform:translateX(100%)}}
.ebqs-who svg{width:clamp(56px,17vh,110px);aspect-ratio:1;color:var(--c)}
.ebqs-who b{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 clamp(24px,4vw,50px)/1.2 ${SERIF}}
.ebqs-who span{color:#e4d8bd}
.ebqs-pair h2{position:absolute;left:0;right:0;top:max(20px,env(safe-area-inset-top),9vh);text-align:center;font:600 clamp(20px,2.6vw,32px)/1.2 ${SERIF}}

.ebqs-bar{position:absolute;left:0;right:0;height:50.5%;background:#000;transform:scaleY(0);transition:transform ${FLOW.close}s cubic-bezier(.65,0,.35,1)}
.ebqs-bar:nth-last-child(3){top:0;transform-origin:top}
.ebqs-bar:nth-last-child(2){bottom:0;transform-origin:bottom}
.ebqs-root:is([data-phase=closing],[data-phase=loading]) .ebqs-bar{transform:none}
.ebqs-root[data-phase=opening]{background:none;pointer-events:none}
.ebqs-root[data-phase=opening] .ebqs-bar{transition-duration:${FLOW.open}s}
.ebqs-way{position:absolute;inset:0;display:grid;place-items:center;padding:0 24px;text-align:center;font:600 clamp(18px,2.4vw,28px)/1.3 ${SERIF};opacity:0;pointer-events:none}
.ebqs-root[data-phase=loading] .ebqs-way{opacity:1;transition:opacity .4s .5s}

.ebqs-calm *{animation:none!important}
.ebqs-calm .ebqs-ring{opacity:.35!important}
.ebqs-calm .ebqs-bar{transform:none;opacity:0;transition-property:opacity}
.ebqs-calm:is([data-phase=closing],[data-phase=loading]) .ebqs-bar{opacity:1}

@media (orientation:portrait) and (max-width:760px){
  .ebqs-search{grid-template-columns:minmax(0,1fr);justify-items:center;gap:22px}
  .ebqs-map{width:min(64vw,38vh)}
  .ebqs-side{width:100%}
  .ebqs-pair{grid-template-columns:none;grid-template-rows:1fr 1fr}
  .ebqs-who:first-child,.ebqs-who:last-child{align-items:center;text-align:center;padding:0 20px}
}
`

export function addStyles(): void {
  if (document.getElementById('ebqs-css')) return
  const s = document.createElement('style')
  s.id = 'ebqs-css'
  s.textContent = CSS
  document.head.append(s)
}
